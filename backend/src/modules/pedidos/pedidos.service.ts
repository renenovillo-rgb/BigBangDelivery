import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, LessThan, Not, QueryFailedError, Repository } from 'typeorm';
import {
  Pedido,
  type CanceladoPor,
  type EstadoPedido,
  type EventoHistorialPedido,
} from '../../entities/pedido.entity';
import { DetallePedido } from '../../entities/detalle-pedido.entity';
import { Tienda } from '../../entities/tienda.entity';
import {
  LiquidacionComision,
  type EmisorFacturaCliente,
} from '../../entities/liquidacion-comision.entity';
import { SuscripcionVendedor } from '../../entities/suscripcion-vendedor.entity';
import { PlanSuscripcion } from '../../entities/plan-suscripcion.entity';
import { User } from '../users/entities/user.entity';
import { EstadoProducto, ProductoEntity, TipoItem } from '../seller/entities/product.entity';
import { aplicarFiltroCatalogoPublico } from '../catalogo/catalogo-visibilidad';
import { CrearPedidoDto, EmitirNotaCreditoPedidoDto } from './dto/crear-pedido.dto';
import { AvanzarPedidoDto } from './dto/gestion-pedido.dto';
import { reponerStock } from './inventario';
import { SriService } from '../seller/sri/services/sri.service';
import { MotivoPenalizacion, PenalizacionVendedor } from '../../entities/penalizacion-vendedor.entity';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FacturaSriEntity, EstadoComprobanteSri } from '../seller/sri/entities/factura-sri.entity';
import { Pago } from '../pagos/entities/pago.entity';
import { PagosService } from '../pagos/pagos.service';

/** Minutos que tiene el vendedor para aceptar un pedido PENDIENTE. */
export const TIEMPO_LIMITE_ACEPTACION_MINUTOS = 30;
/** Multas internas que se descuentan en la liquidación del vendedor. */
export const MULTA_CANCELACION_VENDEDOR = 1.0;
export const MULTA_SIN_RESPUESTA = 1.5;

/** Envío por tienda: gratis desde este subtotal (sin IVA, antes del descuento). */
export const ENVIO_GRATIS_DESDE = 20;
export const COSTO_ENVIO = 2.5;
/** Cupón de bienvenida: 10 % en el primer pedido del comprador con compra mínima de $10.00. */
export const CUPON_MINIMO_SUBTOTAL = 10;
export const CUPON_BIENVENIDA = { codigo: 'HORIZONTE10', porcentaje: 10 };
export const PORCENTAJE_COMISION_POR_DEFECTO = 10;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Siguiente paso permitido para el vendedor. */
const SIGUIENTE_ESTADO: Partial<Record<EstadoPedido, EstadoPedido>> = {
  PENDIENTE: 'CONFIRMADO',
  CONFIRMADO: 'EN_PREPARACION',
  EN_PREPARACION: 'LISTO',
  LISTO: 'COMPLETADO',
};

/** El vendedor puede cancelar hasta antes de entregar; el comprador, solo antes de la confirmación. */
const CANCELABLE_POR_VENDEDOR: EstadoPedido[] = [
  'PENDIENTE',
  'CONFIRMADO',
  'EN_PREPARACION',
  'LISTO',
];

const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

type ProductoConTienda = ProductoEntity & { tienda?: Tienda };

/** Pedido calculado para una tienda, antes de guardarlo. */
interface BorradorPedido {
  tiendaId: string;
  tienda: Tienda;
  productos: ProductoConTienda[];
  cantidades: Map<string, number>;
  lineas: DetallePedido[];
  subtotal: number;
  descuento: number;
  montoIva: number;
  costoEnvio: number;
  total: number;
  emailComprador: string;
}

@Injectable()
export class PedidosService {
  async penalizacionesDeTienda(usuarioId: string) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    const penalizaciones = await this.penalizacionRepo.find({
      where: { tiendaId: tienda.id },
      relations: { pedido: true },
      order: { fechaCreacion: 'DESC' },
    });

    const totalPendiente = redondear(
      penalizaciones
        .filter((m) => m.estado === 'PENDIENTE_DESCUENTO')
        .reduce((acc, m) => acc + Number(m.monto), 0),
    );

    return {
      totalPendiente,
      penalizaciones: penalizaciones.map((m) => ({
        id: m.id,
        pedidoId: m.pedidoId,
        numeroPedido: m.pedido?.numeroPedido ?? null,
        motivo: m.motivo,
        monto: m.monto,
        estado: m.estado,
        detalle: m.detalle,
        fechaCreacion: m.fechaCreacion,
      })),
    };
  }
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(PenalizacionVendedor)
    private readonly penalizacionRepo: Repository<PenalizacionVendedor>,
    @InjectRepository(Pedido) private readonly pedidoRepo: Repository<Pedido>,
    @InjectRepository(Tienda) private readonly tiendaRepo: Repository<Tienda>,
    private readonly sriService: SriService,
    private readonly pagosService: PagosService,
  ) {}

  // ───────────────────────── Comprador ─────────────────────────

  /**
   * Valida el cupón en tiempo real desde el carrito del comprador sin crear un pedido.
   */
  async consultarValidezCupon(
    compradorId: string,
    codigoRaw?: string,
    subtotal?: number,
  ): Promise<{ valido: boolean; porcentaje: number; motivo?: string }> {
    const codigo = (codigoRaw ?? '').trim().toUpperCase();
    if (!codigo || codigo !== CUPON_BIENVENIDA.codigo) {
      return {
        valido: false,
        porcentaje: 0,
        motivo: 'El cupón ingresado no es válido.',
      };
    }

    if (subtotal !== undefined && subtotal < CUPON_MINIMO_SUBTOTAL) {
      return {
        valido: false,
        porcentaje: 0,
        motivo: 'El cupón HORIZONTE10 aplica en compras desde $10.00 de subtotal.',
      };
    }

    const previos = await this.pedidoRepo.count({
      where: { compradorId, estadoPedido: Not('CANCELADO') },
    });
    if (previos > 0) {
      return {
        valido: false,
        porcentaje: 0,
        motivo: `El cupón ${CUPON_BIENVENIDA.codigo} solo aplica a tu primer pedido.`,
      };
    }

    return {
      valido: true,
      porcentaje: CUPON_BIENVENIDA.porcentaje,
    };
  }

  /**
   * Checkout (diagramas 1.3 y 4.1). Se crea un pedido por tienda, porque cada tienda
   * factura y cobra por separado:
   * 1. BR-04: si este checkout ya creó sus pedidos, se devuelven (reintento tras un corte).
   * 2. BR-03: se revalidan precios, stock y tienda abierta y se calculan los totales.
   * 3. Tarjeta: se preautoriza el total de cada pedido. Efectivo: reglas de elegibilidad (BR-10).
   * 4. En una transacción se revalida todo otra vez (bloqueando filas), se descuenta el stock
   *    y se guardan los pedidos con su pago. Si algo falla, se libera la preautorización.
   */
  async crearPedidos(compradorId: string, dto: CrearPedidoDto) {
    const existentes = await this.pedidosDelCheckout(compradorId, dto.checkoutId);
    if (existentes) return existentes;

    const previo = await this.dataSource.transaction((manager) =>
      this.calcularCarrito(manager, compradorId, dto),
    );
    this.pagosService.validarContraEntrega(
      dto.medioPago,
      previo.map((b) => b.total),
      dto.pagaCon,
    );

    let autorizados: Pago[] = [];
    if (dto.medioPago === 'tarjeta') {
      autorizados = await this.pagosService.autorizarCheckout({
        compradorId,
        checkoutId: dto.checkoutId,
        escenario: dto.escenarioPrueba!,
        montos: previo.map((b) => ({ tiendaId: b.tiendaId, monto: b.total })),
      });
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const borradores = await this.calcularCarrito(manager, compradorId, dto);

        if (dto.medioPago === 'tarjeta') {
          const cambiaron = borradores.some((b) => {
            const pago = autorizados.find((p) => p.tiendaId === b.tiendaId);
            return !pago || Math.abs(pago.monto - b.total) >= 0.005;
          });
          if (cambiaron || borradores.length !== autorizados.length) {
            throw new ConflictException(
              'Los precios o el stock cambiaron mientras pagabas. No se te cobró nada: revisa tu carrito e inténtalo de nuevo.',
            );
          }
        }

        await this.descontarStock(manager, borradores);

        const ahora = new Date();
        const fechaLimiteAceptacion = new Date(
          ahora.getTime() + TIEMPO_LIMITE_ACEPTACION_MINUTOS * 60 * 1000,
        );
        const notaInicial = dto.notas?.trim() || undefined;
        const creados: Pedido[] = [];
        const pagos = new Map<string, Pago>();

        for (const b of borradores) {
          const historialInicial: EventoHistorialPedido[] = [
            {
              estado: 'PENDIENTE',
              fecha: ahora.toISOString(),
              actor: 'comprador',
              ...(notaInicial ? { nota: notaInicial } : {}),
            },
          ];

          const pedido = await manager.save(
            manager.create(Pedido, {
              numeroPedido: await this.siguienteNumero(manager),
              tiendaId: b.tiendaId,
              checkoutId: dto.checkoutId,
              compradorId,
              nombreCliente: dto.facturacion.nombre,
              identificacionCliente: dto.facturacion.identificacion,
              emailCliente: b.emailComprador,
              telefonoCliente: dto.facturacion.telefono,
              direccionEntrega: dto.facturacion.direccion,
              subtotal: b.subtotal,
              descuento: b.descuento,
              montoIva: b.montoIva,
              costoEnvio: b.costoEnvio,
              total: b.total,
              medioPago: dto.medioPago,
              estadoPedido: 'PENDIENTE',
              estadoPago: 'pendiente',
              fechaLimiteAceptacion,
              notas: notaInicial ?? null,
              historialEstados: historialInicial,
            }),
          );
          for (const linea of b.lineas) linea.pedidoId = pedido.id;
          pedido.items = await manager.save(b.lineas);
          pedido.tienda = b.tienda;
          creados.push(pedido);

          if (dto.medioPago === 'tarjeta') {
            const pago = autorizados.find((p) => p.tiendaId === b.tiendaId)!;
            await this.pagosService.vincularPedido(manager, pago, pedido.id);
            pagos.set(pedido.id, pago);
          } else {
            pagos.set(
              pedido.id,
              await this.pagosService.crearPagoContraEntrega(manager, {
                pedidoId: pedido.id,
                checkoutId: dto.checkoutId,
                tiendaId: b.tiendaId,
                compradorId,
                metodo: dto.medioPago,
                monto: b.total,
                pagaCon: dto.medioPago === 'efectivo' ? dto.pagaCon : undefined,
              }),
            );
          }
        }

        return {
          pedidos: creados.map((p) =>
            this.aVista(p, null, this.pagosService.aVista(pagos.get(p.id)!)),
          ),
        };
      });
    } catch (error) {
      // Corrección al diagrama 4.1: autorizado pero sin pedido → se libera la retención.
      if (autorizados.length > 0) {
        await this.pagosService.liberarAutorizaciones(
          autorizados,
          'No se pudo crear el pedido: se liberó la preautorización.',
        );
      }
      // Dos confirmaciones simultáneas del mismo checkout: la otra ya creó los pedidos.
      if (error instanceof QueryFailedError && (error as { code?: string }).code === '23505') {
        const ya = await this.pedidosDelCheckout(compradorId, dto.checkoutId);
        if (ya) return ya;
      }
      throw error;
    }
  }

  /** BR-04: pedidos que ya creó este checkout, o null si todavía no existe ninguno. */
  private async pedidosDelCheckout(compradorId: string, checkoutId: string) {
    const pedidos = await this.pedidoRepo.find({
      where: { checkoutId },
      relations: { items: true, tienda: true },
      order: { fechaCreacion: 'ASC' },
    });
    if (pedidos.length === 0) return null;
    if (pedidos.some((p) => p.compradorId !== compradorId)) {
      throw new ForbiddenException('Este checkout no te pertenece.');
    }
    const pagos = await this.pagosService.mapaPorPedido(pedidos.map((p) => p.id));
    return { pedidos: pedidos.map((p) => this.aVista(p, null, pagos.get(p.id) ?? null)) };
  }

  /**
   * Valida el carrito con la regla del catálogo (bloqueando los productos) y calcula cada
   * pedido por tienda, sin guardar nada. Se usa antes de cobrar y otra vez al crear.
   */
  private async calcularCarrito(
    manager: EntityManager,
    compradorId: string,
    dto: CrearPedidoDto,
  ): Promise<BorradorPedido[]> {
    // Se suman las líneas repetidas del mismo producto.
    const cantidades = new Map<string, number>();
    for (const item of dto.items) {
      cantidades.set(item.productoId, (cantidades.get(item.productoId) ?? 0) + item.cantidad);
    }

    const comprador = await manager.findOne(User, { where: { id: compradorId } });
    if (!comprador || comprador.estado !== 'activo') {
      throw new ForbiddenException('Tu cuenta no está activa para hacer pedidos.');
    }

    const productos = await this.bloquearProductosVisibles(manager, Array.from(cantidades.keys()));

    for (const [productoId, cantidad] of cantidades) {
      const producto = productos.find((p) => p.id === productoId);
      if (!producto) {
        throw new ConflictException(
          'Uno de los productos de tu carrito ya no está disponible. Actualiza tu carrito e inténtalo de nuevo.',
        );
      }
      if (producto.tienda && !producto.tienda.abierta) {
        throw new ConflictException(
          `${producto.tienda.nombreComercial} está cerrada por ahora y no recibe pedidos. Quita sus productos del carrito o inténtalo más tarde.`,
        );
      }
      if (producto.tipo === TipoItem.SERVICIO) {
        throw new BadRequestException(
          `"${producto.nombre}" es un servicio: solicítalo desde su ficha.`,
        );
      }
      if (
        producto.stock !== null &&
        producto.stock !== undefined &&
        producto.stock < cantidad
      ) {
        throw new ConflictException(
          `Solo quedan ${producto.stock} de "${producto.nombre}". Ajusta la cantidad e inténtalo de nuevo.`,
        );
      }
    }

    const subtotalCarrito = redondear(
      productos.reduce(
        (acc, p) => acc + redondear(p.precio * (cantidades.get(p.id) ?? 0)),
        0,
      ),
    );
    const descuentoPorcentaje = await this.validarCupon(
      manager,
      compradorId,
      dto.cupon,
      subtotalCarrito,
    );

    const porTienda = new Map<string, ProductoConTienda[]>();
    for (const p of productos) {
      const lista = porTienda.get(p.tienda!.id) ?? [];
      lista.push(p);
      porTienda.set(p.tienda!.id, lista);
    }

    const borradores: BorradorPedido[] = [];
    for (const [tiendaId, deTienda] of porTienda) {
      const lineas = deTienda.map((p) => {
        const cantidad = cantidades.get(p.id)!;
        const bruto = redondear(p.precio * cantidad);
        const descuento = redondear((bruto * descuentoPorcentaje) / 100);
        const valorIva = redondear(((bruto - descuento) * p.tarifaIva) / 100);
        return manager.create(DetallePedido, {
          productoId: p.id,
          nombreProducto: p.nombre,
          unidadMedida: p.unidadMedida ?? null,
          cantidad,
          precioUnitario: p.precio,
          subtotal: bruto,
          descuento,
          tarifaIva: p.tarifaIva,
          valorIva,
        });
      });

      const subtotal = redondear(lineas.reduce((s, l) => s + l.subtotal, 0));
      const descuento = redondear(lineas.reduce((s, l) => s + l.descuento, 0));
      const montoIva = redondear(lineas.reduce((s, l) => s + l.valorIva, 0));
      const costoEnvio = subtotal >= ENVIO_GRATIS_DESDE ? 0 : COSTO_ENVIO;
      borradores.push({
        tiendaId,
        tienda: deTienda[0].tienda!,
        productos: deTienda,
        cantidades,
        lineas,
        subtotal,
        descuento,
        montoIva,
        costoEnvio,
        total: redondear(subtotal - descuento + montoIva + costoEnvio),
        emailComprador: comprador.email,
      });
    }
    return borradores;
  }

  /** Descuenta el stock; si llega a 0, el producto queda AGOTADO (sigue aprobado). */
  private async descontarStock(manager: EntityManager, borradores: BorradorPedido[]) {
    const todos: ProductoConTienda[] = [];
    for (const b of borradores) {
      for (const producto of b.productos) {
        if (producto.stock === null || producto.stock === undefined) continue;
        producto.stock -= b.cantidades.get(producto.id) ?? 0;
        if (producto.stock === 0 && producto.estado === EstadoProducto.PUBLICADO) {
          producto.estado = EstadoProducto.AGOTADO;
        }
        todos.push(producto);
      }
    }
    if (todos.length === 0) return;
    await manager.save(
      ProductoEntity,
      todos.map(({ tienda: _tienda, ...p }) => p),
    );
  }

  async misPedidos(compradorId: string) {
    const pedidos = await this.pedidoRepo.find({
      where: { compradorId },
      relations: { items: true, tienda: true },
      order: { fechaCreacion: 'DESC' },
      take: 100,
    });
    const ids = pedidos.map((p) => p.id);
    const [facturasMap, pagosMap] = await Promise.all([
      this.mapaFacturasPorPedido(ids),
      this.pagosService.mapaPorPedido(ids),
    ]);
    return pedidos.map((p) =>
      this.aVista(p, facturasMap.get(p.id) ?? null, pagosMap.get(p.id) ?? null),
    );
  }

  async miPedido(compradorId: string, id: string) {
    const pedido = await this.pedidoRepo.findOne({
      where: { id, compradorId },
      relations: { items: true, tienda: true },
    });
    if (!pedido) throw new NotFoundException('Pedido no encontrado.');
    const [facturasMap, pagosMap] = await Promise.all([
      this.mapaFacturasPorPedido([pedido.id]),
      this.pagosService.mapaPorPedido([pedido.id]),
    ]);
    return this.aVista(pedido, facturasMap.get(pedido.id) ?? null, pagosMap.get(pedido.id) ?? null);
  }

  /** El comprador solo puede cancelar mientras el vendedor no haya confirmado el pedido. */
  async cancelarComoComprador(compradorId: string, id: string, motivo?: string) {
    return this.cancelar(
      id,
      { compradorId },
      'comprador',
      motivo || null,
      ['PENDIENTE'],
      'El vendedor ya confirmó tu pedido: para cancelarlo, comunícate con la tienda.',
    );
  }

  // ───────────────────────── Vendedor ─────────────────────────

  async pedidosDeTienda(usuarioId: string, estado?: EstadoPedido) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    const pedidos = await this.pedidoRepo.find({
      where: { tiendaId: tienda.id, ...(estado ? { estadoPedido: estado } : {}) },
      relations: { items: true },
      order: { fechaCreacion: 'DESC' },
      take: 200,
    });
    const ids = pedidos.map((p) => p.id);
    const [facturasMap, pagosMap] = await Promise.all([
      this.mapaFacturasPorPedido(ids),
      this.pagosService.mapaPorPedido(ids),
    ]);
    return pedidos.map((p) =>
      this.aVista(p, facturasMap.get(p.id) ?? null, pagosMap.get(p.id) ?? null),
    );
  }

  /** Avanza el pedido exactamente un paso; exige evidencia al entregar y genera la liquidación de comisión. */
  async avanzar(usuarioId: string, id: string, dto: AvanzarPedidoDto) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    const notaLimpia = dto.nota?.trim() || undefined;
    const evidenciaLimpia = dto.evidenciaUrl?.trim() || undefined;

    if (dto.estado === 'COMPLETADO' && !evidenciaLimpia) {
      throw new BadRequestException(
        'Debes adjuntar una foto de evidencia de entrega para marcar el pedido como entregado.',
      );
    }

    const { pedido, detalles } = await this.dataSource.transaction(async (manager) => {
      const pedido = await manager.findOne(Pedido, {
        where: { id, tiendaId: tienda.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!pedido) throw new NotFoundException('Pedido no encontrado.');
      const siguiente = SIGUIENTE_ESTADO[pedido.estadoPedido];
      if (siguiente !== dto.estado) {
        throw new ConflictException(
          pedido.estadoPedido === dto.estado
            ? 'El pedido ya está en ese estado.'
            : `El pedido está ${pedido.estadoPedido.toLowerCase().replace('_', ' ')} y no puede pasar a ese estado.`,
        );
      }

      const historialActual = this.historialBase(pedido);
      historialActual.push({
        estado: siguiente,
        fecha: new Date().toISOString(),
        actor: 'vendedor',
        ...(notaLimpia ? { nota: notaLimpia } : {}),
        ...(evidenciaLimpia ? { evidenciaUrl: evidenciaLimpia } : {}),
      });

      pedido.estadoPedido = siguiente;
      pedido.historialEstados = historialActual;
      if (siguiente === 'COMPLETADO') {
        if (await this.pagosService.tienePago(manager, pedido.id)) {
          // Contra entrega: el vendedor declara lo cobrado; la captura o la conciliación
          // se hacen al confirmar la transacción (cerrarFinanciero).
          await this.pagosService.registrarCobro(manager, pedido.id, dto.montoCobrado);
        } else {
          // Pedido anterior a la pasarela: el vendedor ya cobró o verificó la transferencia.
          pedido.estadoPago = 'pagado';
        }
      }
      await manager.save(pedido);

      if (siguiente === 'COMPLETADO') {
        await this.registrarLiquidacionComision(manager, pedido, tienda);
      }

      pedido.items = await manager.find(DetallePedido, { where: { pedidoId: id } });
      pedido.tienda = tienda;
      return { pedido, detalles: pedido.items };
    });

    // Diagrama 4.2: entregado → capturar el monto autorizado o conciliar el efectivo.
    if (dto.estado === 'COMPLETADO') {
      await this.cierreFinanciero(pedido);
    }

    const emisorFacturaCliente: EmisorFacturaCliente = /^\d{13}$/.test(tienda.ruc ?? '')
      ? 'COMERCIO'
      : 'PLATAFORMA_TERCEROS';

    let facturaSri = null;
    if (dto.estado === 'COMPLETADO' && emisorFacturaCliente === 'PLATAFORMA_TERCEROS') {
      try {
        const resp = await this.sriService.emitirDesdePedido(usuarioId, pedido, detalles);
        facturaSri = resp.factura;
      } catch (error) {
        console.error(
          `Error al emitir factura SRI para el pedido ${pedido.numeroPedido}:`,
          error,
        );
        // Si el SRI falla temporalmente, el pedido igual queda entregado
        // y la factura se puede emitir luego desde Ventas y facturas.
      }
    }

    const [facturasMap, pagosMap] = await Promise.all([
      this.mapaFacturasPorPedido([pedido.id]),
      this.pagosService.mapaPorPedido([pedido.id]),
    ]);
    return {
      ...this.aVista(pedido, facturasMap.get(pedido.id) ?? null, pagosMap.get(pedido.id) ?? null),
      emisorFacturaCliente,
      ...(facturaSri ? { facturaSri } : {}),
    };
  }

  async cancelarComoVendedor(usuarioId: string, id: string, motivo: string) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    return this.cancelar(
      id,
      { tiendaId: tienda.id },
      'vendedor',
      motivo,
      CANCELABLE_POR_VENDEDOR,
      'Un pedido entregado no se puede cancelar.',
    );
  }

  /**
   * Emite una Nota de Crédito SRI para un pedido ya COMPLETADO (ej. devolución o producto dañado).
   * No genera multa al vendedor y solo repone stock si se indica explícitamente.
   */
  async emitirNotaCreditoPorDevolucion(
    usuarioId: string,
    id: string,
    dto: EmitirNotaCreditoPedidoDto,
  ) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    const motivoLimpio = dto.motivo.trim();

    const { pedido, detalles } = await this.dataSource.transaction(async (manager) => {
      const pedido = await manager.findOne(Pedido, {
        where: { id, tiendaId: tienda.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!pedido) throw new NotFoundException('Pedido no encontrado.');
      if (pedido.estadoPedido !== 'COMPLETADO') {
        throw new ConflictException(
          'Solo se puede emitir Nota de Crédito por devolución en pedidos entregados (COMPLETADO).',
        );
      }
      if (pedido.estadoPago === 'reembolsado') {
        throw new ConflictException(
          'Este pedido ya tiene una Nota de Crédito aplicada y figura como reembolsado.',
        );
      }

      const detalles = await manager.find(DetallePedido, { where: { pedidoId: id } });

      pedido.items = detalles;
      pedido.tienda = tienda;
      return { pedido, detalles };
    });

    // Se emite fuera de la transacción para no bloquear la fila del pedido durante el SOAP del SRI
    const respNc = await this.sriService.emitirNotaCreditoDesdePedido(
      pedido,
      motivoLimpio,
      detalles,
    );

    if (!respNc) {
      throw new ConflictException(
        'Este pedido no tiene una factura SRI autorizada para emitir Nota de Crédito.',
      );
    }

    // Si la NC quedó autorizada, actualizamos estadoPago, historial y reponemos stock (si aplica)
    if (respNc.factura.estadoSri === 'AUTORIZADA') {
      const historialActual = this.historialBase(pedido);
      historialActual.push({
        estado: pedido.estadoPedido,
        fecha: new Date().toISOString(),
        actor: 'vendedor',
        nota: `Nota de Crédito ${respNc.factura.numeroFactura} emitida. Motivo: ${motivoLimpio}`,
      });

      await this.dataSource.transaction(async (manager) => {
        if (dto.reponerStock) {
          await reponerStock(manager, detalles);
        }
        await manager.update(Pedido, pedido.id, {
          estadoPago: 'reembolsado',
          historialEstados: historialActual,
        });
      });

      pedido.estadoPago = 'reembolsado';
      pedido.historialEstados = historialActual;
      // Reembolso real del pago (tarjeta) o registro de la devolución (contra entrega).
      try {
        await this.pagosService.reembolsar(
          pedido.id,
          `Nota de Crédito ${respNc.factura.numeroFactura}.`,
        );
      } catch (error) {
        console.error(`No se pudo reembolsar el pago del pedido ${pedido.numeroPedido}:`, error);
      }
    }

    const pagosMap = await this.pagosService.mapaPorPedido([pedido.id]);
    return {
      ...this.aVista(pedido, null, pagosMap.get(pedido.id) ?? null),
      notaCreditoSri: respNc.factura,
    };
  }

   /** Revisa cada minuto los pedidos PENDIENTE cuya fechaLimiteAceptacion ya venció. */
  @Cron(CronExpression.EVERY_MINUTE)
  async expirarPedidosSinRespuesta() {
    const vencidos = await this.pedidoRepo.find({
      where: {
        estadoPedido: 'PENDIENTE',
        fechaLimiteAceptacion: LessThan(new Date()),
      },
      select: { id: true, tiendaId: true, numeroPedido: true },
    });

    for (const p of vencidos) {
      try {
        await this.cancelar(
          p.id,
          { tiendaId: p.tiendaId },
          'sistema',
          `Expirado automáticamente por superar los ${TIEMPO_LIMITE_ACEPTACION_MINUTOS} min sin respuesta del vendedor.`,
          ['PENDIENTE'],
          'El pedido ya fue atendido.',
        );
      } catch (error) {
        console.error(`No se pudo expirar el pedido ${p.numeroPedido}:`, error);
      }
    }
  }

  // ───────────────────────── Internos ─────────────────────────

  private historialBase(pedido: Pedido): EventoHistorialPedido[] {
    if (Array.isArray(pedido.historialEstados) && pedido.historialEstados.length > 0) {
      return [...pedido.historialEstados];
    }
    return [
      {
        estado: pedido.estadoPedido,
        fecha: pedido.fechaCreacion.toISOString(),
        actor: 'comprador',
        ...(pedido.notas ? { nota: pedido.notas } : {}),
      },
    ];
  }

  private async mapaFacturasPorPedido(pedidoIds: string[]) {
    const mapa = new Map<string, string>();
    if (pedidoIds.length === 0) return mapa;

    const facturas = await this.dataSource.getRepository(FacturaSriEntity).find({
      where: {
        pedidoId: In(pedidoIds),
        vendedorId: Not(IsNull()),
        tipoComprobante: '01',
        estadoSri: EstadoComprobanteSri.AUTORIZADA,
      },
      select: {
        pedidoId: true,
        numeroFactura: true,
      },
      order: { fechaEmision: 'DESC' },
    });

    for (const f of facturas) {
      if (f.pedidoId && !mapa.has(f.pedidoId)) {
        mapa.set(f.pedidoId, f.numeroFactura);
      }
    }
    return mapa;
  }

  /**
   * Genera la liquidación de comisión de plataforma al completarse un pedido (idempotente por pedidoId).
   */
  private async registrarLiquidacionComision(
    manager: EntityManager,
    pedido: Pedido,
    tienda: Tienda,
  ): Promise<void> {
    const existente = await manager.findOne(LiquidacionComision, {
      where: { pedidoId: pedido.id },
    });
    if (existente) return;

    const suscripcion = await manager.findOne(SuscripcionVendedor, {
      where: { tiendaId: tienda.id, estado: 'activa' },
      order: { fechaFin: 'DESC' },
    });

    const plan =
      suscripcion && UUID_RE.test(suscripcion.planId)
        ? await manager.findOne(PlanSuscripcion, { where: { id: suscripcion.planId } })
        : null;

    const porcentajeComision = redondear(
      plan?.comisionPorcentaje ?? PORCENTAJE_COMISION_POR_DEFECTO,
    );
    const montoBrutoPedido = redondear(pedido.total);
    const montoComision = redondear((montoBrutoPedido * porcentajeComision) / 100);
    const montoNetoComercio = redondear(montoBrutoPedido - montoComision);
    const emisorFacturaCliente: EmisorFacturaCliente = /^\d{13}$/.test(tienda.ruc ?? '')
      ? 'COMERCIO'
      : 'PLATAFORMA_TERCEROS';

    const numeroFacturaPlataforma = await this.siguienteNumeroComision(manager);

    await manager.save(
      manager.create(LiquidacionComision, {
        numeroFacturaPlataforma,
        pedidoId: pedido.id,
        tiendaId: tienda.id,
        montoBrutoPedido,
        porcentajeComision,
        montoComision,
        montoNetoComercio,
        montoPenalizaciones: 0,
        emisorFacturaCliente,
        estadoLiquidacion: 'PENDIENTE',
      }),
    );
  }

  private async cancelar(
    id: string,
    alcance: { compradorId?: string; tiendaId?: string },
    por: CanceladoPor,
    motivo: string | null,
    permitidos: EstadoPedido[],
    mensajeNoPermitido: string,
  ) {
    const { pedido, estadoPrevio, motivoLimpio } = await this.dataSource.transaction(
      async (manager) => {
        const pedido = await manager.findOne(Pedido, {
          where: { id, ...alcance },
          lock: { mode: 'pessimistic_write' },
        });
        if (!pedido) throw new NotFoundException('Pedido no encontrado.');
        if (pedido.estadoPedido === 'CANCELADO') {
          throw new ConflictException('El pedido ya está cancelado.');
        }
        if (!permitidos.includes(pedido.estadoPedido)) {
          throw new ConflictException(mensajeNoPermitido);
        }

        const estadoPrevio = pedido.estadoPedido;
        const motivoLimpio = motivo?.trim() || null;
        const historialActual = this.historialBase(pedido);
        historialActual.push({
          estado: 'CANCELADO',
          fecha: new Date().toISOString(),
          actor: por,
          ...(motivoLimpio ? { nota: motivoLimpio } : {}),
        });

        pedido.estadoPedido = 'CANCELADO';
        pedido.canceladoPor = por;
        pedido.motivoCancelacion = motivoLimpio;
        pedido.historialEstados = historialActual;
        await manager.save(pedido);

        const detalles = await manager.find(DetallePedido, { where: { pedidoId: id } });
        await reponerStock(manager, detalles);

        if (por === 'vendedor' || por === 'sistema') {
          const motivoPenalizacion: MotivoPenalizacion =
            por === 'sistema' ? 'SIN_RESPUESTA' : 'CANCELACION_VENDEDOR';
          const monto =
            motivoPenalizacion === 'SIN_RESPUESTA'
              ? MULTA_SIN_RESPUESTA
              : MULTA_CANCELACION_VENDEDOR;

          const yaPenalizado = await manager.findOne(PenalizacionVendedor, {
            where: { pedidoId: pedido.id },
          });
          if (!yaPenalizado) {
            await manager.save(
              manager.create(PenalizacionVendedor, {
                tiendaId: pedido.tiendaId,
                pedidoId: pedido.id,
                motivo: motivoPenalizacion,
                monto,
                estado: 'PENDIENTE_DESCUENTO',
                detalle: motivoLimpio,
              }),
            );
          }
        }

        pedido.items = detalles;
        // No se carga con la consulta bloqueada: FOR UPDATE no admite el lado opcional de un JOIN.
        pedido.tienda = (await manager.findOne(Tienda, { where: { id: pedido.tiendaId } }))!;
        return { pedido, estadoPrevio, motivoLimpio };
      },
    );

    // Diagrama 4.2: cancelado, rechazado o expirado → liberar la preautorización o anular el cobro.
    await this.cierreFinanciero(pedido);

    // Fuera de la transacción para que un fallo del SRI no revierta la cancelación ni el stock
    let notaCreditoSri = null;
    if (['CONFIRMADO', 'EN_PREPARACION', 'LISTO'].includes(estadoPrevio)) {
      try {
        const respNc = await this.sriService.emitirNotaCreditoDesdePedido(
          pedido,
          motivoLimpio ?? 'Cancelación de pedido',
        );
        notaCreditoSri = respNc?.factura ?? null;
      } catch (error) {
        console.error(
          `Error al emitir Nota de Crédito SRI para el pedido ${pedido.numeroPedido}:`,
          error,
        );
      }
    }

    const pagosMap = await this.pagosService.mapaPorPedido([pedido.id]);
    return {
      ...this.aVista(pedido, null, pagosMap.get(pedido.id) ?? null),
      ...(notaCreditoSri ? { notaCreditoSri } : {}),
    };
  }

  /**
   * Acción financiera del estado final, fuera de la transacción del pedido: si el proveedor
   * falla, el pedido igual queda en su estado y el cron de pagos reintenta el cierre.
   */
  private async cierreFinanciero(pedido: Pedido) {
    try {
      await this.pagosService.cerrarFinanciero(pedido.id);
      const actualizado = await this.pedidoRepo.findOne({
        where: { id: pedido.id },
        select: { id: true, estadoPago: true },
      });
      if (actualizado) pedido.estadoPago = actualizado.estadoPago;
    } catch (error) {
      console.error(`Cierre financiero pendiente del pedido ${pedido.numeroPedido}:`, error);
    }
  }

  private async tiendaDelVendedor(usuarioId: string): Promise<Tienda> {
    const tienda = await this.tiendaRepo.findOne({ where: { vendedorId: usuarioId } });
    if (!tienda) {
      throw new NotFoundException('Primero configura tu tienda para recibir pedidos.');
    }
    return tienda;
  }

  /** Productos visibles en el catálogo, bloqueados para descontar stock sin carreras. */
  private async bloquearProductosVisibles(
    manager: EntityManager,
    ids: string[],
  ): Promise<ProductoConTienda[]> {
    const qb = manager
      .getRepository(ProductoEntity)
      .createQueryBuilder('p')
      .innerJoin('p.vendedor', 'pv')
      .innerJoinAndMapOne('p.tienda', Tienda, 't', 't.vendedorId = pv.usuarioId')
      .where('p.id IN (:...ids)', { ids })
      .orderBy('p.id', 'ASC')
      .setLock('pessimistic_write', undefined, ['p']);
    return aplicarFiltroCatalogoPublico(qb, 'p').getMany();
  }

  /** Devuelve el porcentaje de descuento del cupón (0 sin cupón). */
  private async validarCupon(
    manager: EntityManager,
    compradorId: string,
    cupon: string | undefined,
    subtotalCarrito: number,
  ): Promise<number> {
    if (!cupon) return 0;
    if (cupon !== CUPON_BIENVENIDA.codigo) {
      throw new BadRequestException('El cupón no es válido.');
    }
    if (subtotalCarrito < CUPON_MINIMO_SUBTOTAL) {
      throw new BadRequestException(
        'El cupón HORIZONTE10 aplica en compras desde $10.00 de subtotal.',
      );
    }
    const previos = await manager.count(Pedido, {
      where: { compradorId, estadoPedido: Not('CANCELADO') },
    });
    if (previos > 0) {
      throw new BadRequestException(
        `El cupón ${CUPON_BIENVENIDA.codigo} solo aplica a tu primer pedido.`,
      );
    }
    return CUPON_BIENVENIDA.porcentaje;
  }

  private async siguienteNumero(manager: EntityManager): Promise<string> {
    const [{ n }] = await manager.query(`SELECT nextval('pedidos_numero_seq') AS n`);
    return `PED-${String(n).padStart(6, '0')}`;
  }

  private async siguienteNumeroComision(manager: EntityManager): Promise<string> {
    const [{ n }] = await manager.query(`SELECT nextval('comisiones_numero_seq') AS n`);
    return `COM-${String(n).padStart(6, '0')}`;
  }

  /** Forma pública del pedido para el comprador y el vendedor. */
  private aVista(
    p: Pedido,
    numeroFactura: string | null = null,
    pago: ReturnType<PagosService['aVista']> | null = null,
  ) {
    return {
      pago,
      id: p.id,
      numeroPedido: p.numeroPedido,
      numeroFactura,
      fechaLimiteAceptacion: p.fechaLimiteAceptacion,
      tiendaId: p.tiendaId,
      tienda: p.tienda
        ? {
            id: p.tienda.id,
            nombreComercial: p.tienda.nombreComercial,
            telefono: p.tienda.telefono,
          }
        : undefined,
      compradorId: p.compradorId,
      nombreCliente: p.nombreCliente,
      identificacionCliente: p.identificacionCliente,
      emailCliente: p.emailCliente,
      telefonoCliente: p.telefonoCliente,
      direccionEntrega: p.direccionEntrega,
      subtotal: p.subtotal,
      descuento: p.descuento,
      montoIva: p.montoIva,
      costoEnvio: p.costoEnvio,
      total: p.total,
      medioPago: p.medioPago,
      estadoPedido: p.estadoPedido,
      estadoPago: p.estadoPago,
      notas: p.notas,
      motivoCancelacion: p.motivoCancelacion,
      canceladoPor: p.canceladoPor,
      historialEstados: Array.isArray(p.historialEstados) ? p.historialEstados : [],
      fechaCreacion: p.fechaCreacion,
      fechaActualizacion: p.fechaActualizacion,
      items: (p.items ?? []).map((i) => ({
        id: i.id,
        productoId: i.productoId,
        nombreProducto: i.nombreProducto,
        unidadMedida: i.unidadMedida,
        cantidad: i.cantidad,
        precioUnitario: i.precioUnitario,
        subtotal: i.subtotal,
        descuento: i.descuento,
        tarifaIva: i.tarifaIva,
        valorIva: i.valorIva,
      })),
    };
  }

}
