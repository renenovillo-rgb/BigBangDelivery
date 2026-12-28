import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource, EntityManager, In, IsNull, LessThan, Not, QueryFailedError, Repository } from 'typeorm';
import { Pedido } from '../../entities/pedido.entity';
import { Pago } from './entities/pago.entity';
import {
  ESTADOS_PAGO_CERRADOS,
  METODOS_CONTRA_ENTREGA,
  diferenciaCobro,
  resumenEstadoPago,
  validarTransicion,
  type EstadoPagoDetalle,
} from './pago-estados';
import {
  PROVEEDOR_PAGOS,
  ProveedorSinRespuestaError,
  type ProveedorPagos,
  type SolicitudProveedor,
} from './proveedores/proveedor-pagos';

/** N2: intentos de pago rechazados permitidos por checkout. */
export const MAX_INTENTOS_PAGO = 3;
/** BR-10: monto máximo por pedido para pagar en efectivo. */
export const MONTO_MAXIMO_EFECTIVO = 100;
/** Una autorización sin pedido se libera pasado este tiempo (el comprador ya no la reintentará). */
export const MINUTOS_LIBERAR_HUERFANAS = 15;

/** Códigos que el frontend usa para decidir qué hacer tras un fallo de pago. */
export type CodigoErrorPago =
  | 'PAGO_RECHAZADO'
  | 'INTENTOS_AGOTADOS'
  | 'PAGO_EN_VERIFICACION'
  | 'PAGO_EN_PROCESO';

function errorPago(
  status: HttpStatus,
  codigo: CodigoErrorPago,
  message: string,
  extra: Record<string, unknown> = {},
): HttpException {
  return new HttpException({ statusCode: status, codigo, message, ...extra }, status);
}

const esContraEntrega = (metodo: string) =>
  (METODOS_CONTRA_ENTREGA as readonly string[]).includes(metodo);

@Injectable()
export class PagosService {
  private readonly logger = new Logger(PagosService.name);
  private procesando = false;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Pago) private readonly pagoRepo: Repository<Pago>,
    @Inject(PROVEEDOR_PAGOS) private readonly proveedor: ProveedorPagos,
  ) {}

  // ───────────────────── 4.1 Cobro al confirmar el pedido ─────────────────────

  /**
   * BR-10: reglas de elegibilidad del efectivo. Si no se cumplen, el comprador debe
   * elegir otro medio (el frontend ofrece la tarjeta).
   */
  validarContraEntrega(metodo: string, totales: number[], pagaCon?: number) {
    if (metodo !== 'efectivo') return;
    const mayor = Math.max(...totales);
    if (mayor > MONTO_MAXIMO_EFECTIVO) {
      throw new BadRequestException(
        `El pago en efectivo está disponible para pedidos de hasta $${MONTO_MAXIMO_EFECTIVO.toFixed(2)}. Elige tarjeta o transferencia.`,
      );
    }
    if (pagaCon === undefined || pagaCon === null) return;
    if (totales.length > 1) {
      throw new BadRequestException(
        'Tu carrito tiene productos de varias tiendas: cada una cobra por separado, así que no indiques con cuánto pagas.',
      );
    }
    if (pagaCon < totales[0]) {
      throw new BadRequestException(
        `El monto con el que pagas ($${pagaCon.toFixed(2)}) es menor que el total ($${totales[0].toFixed(2)}).`,
      );
    }
  }

  /**
   * Preautoriza el monto de cada pedido del checkout (uno por tienda). Devuelve los pagos
   * AUTORIZADOS o lanza un error con código para el frontend:
   * - PAGO_RECHAZADO: se puede reintentar (quedan intentos, N2).
   * - INTENTOS_AGOTADOS: se cancela el checkout y el carrito se conserva.
   * - PAGO_EN_VERIFICACION: el proveedor no respondió y la consulta tampoco; no se reintenta
   *   a ciegas (se cobraría dos veces): se vuelve a consultar en el siguiente intento o en el cron.
   */
  async autorizarCheckout(params: {
    compradorId: string;
    checkoutId: string;
    escenario: string;
    montos: { tiendaId: string; monto: number }[];
  }): Promise<Pago[]> {
    const { compradorId, checkoutId, escenario, montos } = params;
    const previos = await this.pagoRepo.find({
      where: { checkoutId, metodo: 'tarjeta' },
      order: { intento: 'ASC' },
    });
    if (previos.some((p) => p.compradorId !== compradorId)) {
      throw new ForbiddenException('Este checkout no te pertenece.');
    }

    for (const p of previos.filter((x) => x.estado === 'EN_VERIFICACION')) {
      await this.resolverVerificacion(p);
    }

    const ultimoIntento = previos.reduce((max, p) => Math.max(max, p.intento), 0);
    if (ultimoIntento > 0) {
      const delUltimo = previos.filter((p) => p.intento === ultimoIntento);
      if (delUltimo.some((p) => p.estado === 'EN_VERIFICACION')) {
        throw errorPago(
          HttpStatus.CONFLICT,
          'PAGO_EN_VERIFICACION',
          'Estamos verificando tu pago con el banco. No vuelvas a pagar: inténtalo de nuevo en un minuto y, si se aprobó, crearemos tu pedido sin cobrarte otra vez.',
        );
      }
      const autorizados = delUltimo.filter((p) => p.estado === 'AUTORIZADO' && !p.pedidoId);
      const coincide =
        autorizados.length === delUltimo.length &&
        autorizados.length === montos.length &&
        montos.every((m) =>
          autorizados.some((p) => p.tiendaId === m.tiendaId && Math.abs(p.monto - m.monto) < 0.005),
        );
      // La autorización ya existía (llegó tarde o tras la verificación): se reutiliza.
      if (coincide) return autorizados;
      // El carrito cambió o el intento quedó a medias: se libera lo que quedó retenido.
      await this.liberarAutorizaciones(autorizados, 'Se reemplazó por un nuevo intento de pago.');
    }

    const intentosFallidos = new Set(
      previos.filter((p) => p.estado === 'RECHAZADO').map((p) => p.intento),
    ).size;
    if (intentosFallidos >= MAX_INTENTOS_PAGO) {
      throw errorPago(
        HttpStatus.PAYMENT_REQUIRED,
        'INTENTOS_AGOTADOS',
        `Superaste los ${MAX_INTENTOS_PAGO} intentos de pago. Cancelamos este checkout; tu carrito se conserva.`,
        { intentosRestantes: 0 },
      );
    }

    const intento = ultimoIntento + 1;
    const pagos: Pago[] = [];
    try {
      for (const m of montos) {
        pagos.push(
          await this.pagoRepo.save(
            this.pagoRepo.create({
              checkoutId,
              intento,
              tiendaId: m.tiendaId,
              compradorId,
              metodo: 'tarjeta',
              proveedor: this.proveedor.nombre,
              estado: 'PENDIENTE',
              monto: m.monto,
              // Explícitos: el transformer numérico convierte undefined en null y pisa el default.
              montoCapturado: 0,
              montoReembolsado: 0,
              claveIdempotencia: `${checkoutId}:${intento}:${m.tiendaId}`,
              escenarioPrueba: escenario,
              historial: [{ estado: 'PENDIENTE', fecha: new Date().toISOString(), nota: `Intento ${intento}` }],
            }),
          ),
        );
      }
    } catch (error) {
      // Dos confirmaciones simultáneas del mismo checkout: la clave de idempotencia es única.
      if (error instanceof QueryFailedError && (error as { code?: string }).code === '23505') {
        throw errorPago(HttpStatus.CONFLICT, 'PAGO_EN_PROCESO', 'Tu pago ya se está procesando. Espera unos segundos.');
      }
      throw error;
    }

    for (const pago of pagos) await this.solicitarAutorizacion(pago);

    const rechazado = pagos.find((p) => p.estado === 'RECHAZADO');
    if (rechazado) {
      await this.liberarAutorizaciones(
        pagos.filter((p) => p.estado === 'AUTORIZADO'),
        'Otro pago del mismo checkout fue rechazado.',
      );
      const restantes = MAX_INTENTOS_PAGO - (intentosFallidos + 1);
      throw errorPago(
        HttpStatus.PAYMENT_REQUIRED,
        restantes > 0 ? 'PAGO_RECHAZADO' : 'INTENTOS_AGOTADOS',
        restantes > 0
          ? `Pago rechazado: ${rechazado.motivoRechazo ?? 'el banco no autorizó el cobro.'} Te quedan ${restantes} intento(s).`
          : `Pago rechazado: ${rechazado.motivoRechazo ?? 'el banco no autorizó el cobro.'} Superaste los ${MAX_INTENTOS_PAGO} intentos; tu carrito se conserva.`,
        { intentosRestantes: restantes },
      );
    }
    if (pagos.some((p) => p.estado === 'EN_VERIFICACION')) {
      throw errorPago(
        HttpStatus.CONFLICT,
        'PAGO_EN_VERIFICACION',
        'El banco no respondió y estamos verificando tu pago. No vuelvas a pagar: inténtalo de nuevo en un minuto.',
      );
    }
    return pagos;
  }

  /** Enlaza el pago autorizado al pedido recién creado (misma transacción que el pedido). */
  async vincularPedido(manager: EntityManager, pago: Pago, pedidoId: string) {
    await manager.update(Pago, pago.id, { pedidoId });
    pago.pedidoId = pedidoId;
  }

  /** Efectivo o transferencia: el pago nace "Por cobrar" junto con el pedido. */
  async crearPagoContraEntrega(
    manager: EntityManager,
    datos: {
      pedidoId: string;
      checkoutId: string;
      tiendaId: string;
      compradorId: string;
      metodo: string;
      monto: number;
      pagaCon?: number;
    },
  ) {
    return manager.save(
      manager.create(Pago, {
        pedidoId: datos.pedidoId,
        checkoutId: datos.checkoutId,
        intento: 1,
        tiendaId: datos.tiendaId,
        compradorId: datos.compradorId,
        metodo: datos.metodo,
        proveedor: 'manual',
        estado: 'POR_COBRAR',
        monto: datos.monto,
        montoCapturado: 0,
        montoReembolsado: 0,
        pagaCon: datos.pagaCon ?? null,
        claveIdempotencia: `${datos.checkoutId}:1:${datos.tiendaId}`,
        historial: [
          {
            estado: 'POR_COBRAR',
            fecha: new Date().toISOString(),
            ...(datos.pagaCon ? { nota: `Paga con $${datos.pagaCon.toFixed(2)}` } : {}),
          },
        ],
      }),
    );
  }

  /** Corrección al diagrama 4.1: si el pago se autorizó pero el pedido no se pudo crear, se libera. */
  async liberarAutorizaciones(pagos: Pago[], nota: string) {
    for (const pago of pagos) {
      try {
        await this.dataSource.transaction(async (manager) => {
          const actual = await manager.findOne(Pago, { where: { id: pago.id }, lock: { mode: 'pessimistic_write' } });
          if (!actual || actual.estado !== 'AUTORIZADO' || actual.pedidoId) return;
          await this.proveedor.liberar(actual.referenciaProveedor!);
          await this.transicionar(manager, actual, 'LIBERADO', nota);
          Object.assign(pago, actual);
        });
      } catch (error) {
        // Si falla, el cron la libera más tarde (MINUTOS_LIBERAR_HUERFANAS).
        this.logger.error(`No se pudo liberar la autorización ${pago.id}`, error as Error);
      }
    }
  }

  private solicitud(pago: Pago): SolicitudProveedor {
    return {
      claveIdempotencia: pago.claveIdempotencia,
      monto: pago.monto,
      escenario: pago.escenarioPrueba,
      creadoEn: pago.fechaCreacion,
    };
  }

  private async solicitarAutorizacion(pago: Pago) {
    let respuesta;
    try {
      respuesta = await this.proveedor.autorizar(this.solicitud(pago));
    } catch (error) {
      // Cualquier fallo de red se trata como "sin respuesta": nunca como rechazo.
      const nota =
        error instanceof ProveedorSinRespuestaError
          ? 'El proveedor no respondió; se consulta la transacción.'
          : 'Error de comunicación con el proveedor; se consulta la transacción.';
      await this.transicionar(this.dataSource.manager, pago, 'EN_VERIFICACION', nota);
      await this.resolverVerificacion(pago);
      return;
    }
    if (respuesta.resultado === 'APROBADA') {
      pago.referenciaProveedor = respuesta.referencia;
      pago.autorizacionVence = respuesta.vence;
      await this.transicionar(this.dataSource.manager, pago, 'AUTORIZADO', 'Monto preautorizado (retenido, sin cobrar).');
    } else {
      pago.motivoRechazo = respuesta.motivo;
      await this.transicionar(this.dataSource.manager, pago, 'RECHAZADO', respuesta.motivo);
    }
  }

  /** "Sin respuesta: consultar la transacción (idempotencia)". */
  private async resolverVerificacion(pago: Pago) {
    let consulta;
    try {
      consulta = await this.proveedor.consultar(this.solicitud(pago));
    } catch {
      return; // Sigue en verificación.
    }
    if (consulta.resultado === 'AUTORIZADA') {
      pago.referenciaProveedor = consulta.referencia;
      pago.autorizacionVence = consulta.vence;
      await this.transicionar(this.dataSource.manager, pago, 'AUTORIZADO', 'La consulta confirmó la autorización.');
    } else if (consulta.resultado === 'NO_EXISTE') {
      pago.motivoRechazo = 'El banco no respondió y la transacción no se registró.';
      await this.transicionar(this.dataSource.manager, pago, 'RECHAZADO', pago.motivoRechazo);
    }
  }

  // ───────────────── 4.2 Cierre financiero según el estado final ─────────────────

  /** Dentro de la transacción de "entregado": el vendedor declara el monto cobrado. */
  async registrarCobro(manager: EntityManager, pedidoId: string, montoCobrado?: number) {
    const pago = await manager.findOne(Pago, { where: { pedidoId }, lock: { mode: 'pessimistic_write' } });
    if (!pago || !esContraEntrega(pago.metodo)) return;
    if (montoCobrado === undefined || montoCobrado === null) {
      throw new BadRequestException(
        `Indica el monto que cobraste al entregar (total del pedido: $${pago.monto.toFixed(2)}).`,
      );
    }
    pago.montoCobrado = montoCobrado;
    await manager.save(pago);
  }

  /** ¿El pedido tiene pago registrado? Los pedidos anteriores a la pasarela no lo tienen. */
  async tienePago(manager: EntityManager, pedidoId: string) {
    return manager.exists(Pago, { where: { pedidoId } });
  }

  /**
   * Aplica la acción financiera del estado final del pedido (BR-08). Es idempotente: se llama
   * después de cada cambio de estado y el cron la repite si un proveedor falló.
   */
  async cerrarFinanciero(pedidoId: string) {
    await this.dataSource.transaction(async (manager) => {
      const pago = await manager.findOne(Pago, { where: { pedidoId }, lock: { mode: 'pessimistic_write' } });
      if (!pago || ESTADOS_PAGO_CERRADOS.includes(pago.estado)) return;
      const pedido = await manager.findOne(Pedido, { where: { id: pedidoId } });
      if (!pedido) return;

      if (pedido.estadoPedido === 'COMPLETADO') {
        if (pago.estado === 'AUTORIZADO') {
          await this.proveedor.capturar(pago.referenciaProveedor!, pago.monto);
          pago.montoCapturado = pago.monto;
          await this.transicionar(manager, pago, 'CAPTURADO', 'Pedido entregado: se cobró el monto autorizado.');
        }
        if (pago.estado === 'CAPTURADO') {
          await this.transicionar(manager, pago, 'CONCILIADO', 'Liquidación del proveedor: monto capturado igual al autorizado.');
        }
        if (pago.estado === 'POR_COBRAR' && pago.montoCobrado !== null) {
          await this.transicionar(manager, pago, 'COBRADO', `El vendedor cobró $${pago.montoCobrado.toFixed(2)}.`);
        }
        if (pago.estado === 'COBRADO') {
          const dif = diferenciaCobro(pago.monto, pago.montoCobrado ?? 0);
          if (dif === 0) {
            await this.transicionar(manager, pago, 'CONCILIADO', 'El monto cobrado cuadra con el total.');
          } else {
            await this.transicionar(
              manager,
              pago,
              'CON_DIFERENCIA',
              `Diferencia de ${dif > 0 ? '+' : '-'}$${Math.abs(dif).toFixed(2)} entre lo cobrado y el total: la revisa el administrador.`,
            );
          }
        }
      } else if (pedido.estadoPedido === 'CANCELADO') {
        // Rechazado, expirado o cancelado antes de la entrega: el cliente no paga nada (BR-11).
        if (pago.estado === 'AUTORIZADO') {
          await this.proveedor.liberar(pago.referenciaProveedor!);
          await this.transicionar(manager, pago, 'LIBERADO', 'Pedido cancelado: se liberó la preautorización.');
        } else if (pago.estado === 'POR_COBRAR') {
          await this.transicionar(manager, pago, 'ANULADO', 'Pedido cancelado: no hay nada que cobrar.');
        }
      }
    });
  }

  /** Devolución tras la entrega (Nota de Crédito autorizada): reembolsa lo cobrado. */
  async reembolsar(pedidoId: string, nota: string) {
    await this.dataSource.transaction(async (manager) => {
      const pago = await manager.findOne(Pago, { where: { pedidoId }, lock: { mode: 'pessimistic_write' } });
      if (!pago) return;
      const electronico = !esContraEntrega(pago.metodo);
      if (electronico && pago.estado === 'CAPTURADO') {
        await this.transicionar(manager, pago, 'CONCILIADO', 'Conciliado antes del reembolso.');
      }
      if (pago.estado !== 'CONCILIADO') return;
      const monto = electronico ? pago.montoCapturado : (pago.montoCobrado ?? pago.monto);
      if (electronico) await this.proveedor.reembolsar(pago.referenciaProveedor!, monto);
      pago.montoReembolsado = monto;
      await this.transicionar(
        manager,
        pago,
        'REEMBOLSADO',
        electronico ? `${nota} Reembolso de $${monto.toFixed(2)} a la tarjeta.` : `${nota} El vendedor devuelve $${monto.toFixed(2)} al cliente.`,
      );
      await this.transicionar(manager, pago, 'CONCILIADO', 'Reembolso registrado.');
    });
  }

  /** "Registrar la diferencia y gestionarla": el administrador la resuelve y concilia. */
  async conciliarDiferencia(pagoId: string, nota: string) {
    return this.dataSource.transaction(async (manager) => {
      const pago = await manager.findOne(Pago, { where: { id: pagoId }, lock: { mode: 'pessimistic_write' } });
      if (!pago) throw new NotFoundException('Pago no encontrado.');
      if (pago.estado !== 'CON_DIFERENCIA') {
        throw new ConflictException('Solo se concilian manualmente los pagos con diferencia.');
      }
      await this.transicionar(manager, pago, 'CONCILIADO', `Diferencia resuelta por administración: ${nota}`);
      return this.aVista(pago);
    });
  }

  private async transicionar(
    manager: EntityManager,
    pago: Pago,
    nuevo: EstadoPagoDetalle,
    nota?: string,
  ) {
    validarTransicion(pago.estado, nuevo);
    pago.estado = nuevo;
    pago.historial = [
      ...(Array.isArray(pago.historial) ? pago.historial : []),
      { estado: nuevo, fecha: new Date().toISOString(), ...(nota ? { nota } : {}) },
    ];
    await manager.save(Pago, pago);
    if (pago.pedidoId) {
      await manager.update(Pedido, pago.pedidoId, {
        estadoPago: resumenEstadoPago(nuevo, pago.montoReembolsado),
      });
    }
  }

  // ───────────────────────── Tareas programadas ─────────────────────────

  /**
   * Cada minuto: resuelve pagos en verificación, libera autorizaciones que quedaron sin
   * pedido y reintenta los cierres financieros que fallaron (BR-05: ninguna espera sin salida).
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async procesarPendientes() {
    if (this.procesando) return;
    this.procesando = true;
    try {
      const enVerificacion = await this.pagoRepo.find({ where: { estado: 'EN_VERIFICACION' }, take: 50 });
      for (const p of enVerificacion) await this.resolverVerificacion(p);

      const limite = new Date(Date.now() - MINUTOS_LIBERAR_HUERFANAS * 60 * 1000);
      const huerfanas = await this.pagoRepo.find({
        where: { estado: 'AUTORIZADO', pedidoId: IsNull(), fechaCreacion: LessThan(limite) },
        take: 50,
      });
      await this.liberarAutorizaciones(huerfanas, 'Autorización sin pedido: se liberó automáticamente.');

      const pendientes = await this.pagoRepo
        .createQueryBuilder('pg')
        .innerJoin(Pedido, 'p', 'p.id = pg.pedidoId')
        .where('pg.estado IN (:...estados)', { estados: ['AUTORIZADO', 'CAPTURADO', 'POR_COBRAR', 'COBRADO'] })
        .andWhere('p.estadoPedido IN (:...finales)', { finales: ['COMPLETADO', 'CANCELADO'] })
        .select('pg.pedido_id', 'pedidoId')
        .limit(50)
        .getRawMany<{ pedidoId: string }>();
      for (const p of pendientes) {
        try {
          await this.cerrarFinanciero(p.pedidoId);
        } catch (error) {
          this.logger.error(`Cierre financiero pendiente del pedido ${p.pedidoId}`, error as Error);
        }
      }
    } catch (error) {
      this.logger.error('Error procesando pagos pendientes', error as Error);
    } finally {
      this.procesando = false;
    }
  }

  // ───────────────────────── Consultas ─────────────────────────

  async mapaPorPedido(pedidoIds: string[]) {
    const mapa = new Map<string, ReturnType<PagosService['aVista']>>();
    if (pedidoIds.length === 0) return mapa;
    const pagos = await this.pagoRepo.find({ where: { pedidoId: In(pedidoIds) } });
    for (const p of pagos) mapa.set(p.pedidoId!, this.aVista(p));
    return mapa;
  }

  async listarParaAdmin(estado?: EstadoPagoDetalle) {
    const pagos = await this.pagoRepo.find({
      where: estado ? { estado } : { estado: Not('PENDIENTE') },
      relations: { pedido: true },
      order: { fechaActualizacion: 'DESC' },
      take: 200,
    });
    return pagos.map((p) => ({
      ...this.aVista(p),
      numeroPedido: p.pedido?.numeroPedido ?? null,
      estadoPedido: p.pedido?.estadoPedido ?? null,
      tiendaId: p.tiendaId,
      checkoutId: p.checkoutId,
      intento: p.intento,
    }));
  }

  aVista(p: Pago) {
    const contraEntrega = esContraEntrega(p.metodo);
    return {
      id: p.id,
      pedidoId: p.pedidoId,
      metodo: p.metodo,
      proveedor: p.proveedor,
      estado: p.estado,
      monto: p.monto,
      montoCapturado: p.montoCapturado,
      montoReembolsado: p.montoReembolsado,
      pagaCon: p.pagaCon,
      cambio: p.pagaCon !== null ? Math.round((p.pagaCon - p.monto) * 100) / 100 : null,
      montoCobrado: p.montoCobrado,
      diferencia:
        contraEntrega && p.montoCobrado !== null ? diferenciaCobro(p.monto, p.montoCobrado) : null,
      referenciaProveedor: p.referenciaProveedor,
      motivoRechazo: p.motivoRechazo,
      autorizacionVence: p.autorizacionVence,
      historial: Array.isArray(p.historial) ? p.historial : [],
      fechaCreacion: p.fechaCreacion,
      fechaActualizacion: p.fechaActualizacion,
    };
  }
}
