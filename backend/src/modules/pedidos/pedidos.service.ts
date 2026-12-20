import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Not, Repository } from 'typeorm';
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
import { CrearPedidoDto } from './dto/crear-pedido.dto';
import { AvanzarPedidoDto } from './dto/gestion-pedido.dto';
import { reponerStock } from './inventario';
import { SriService } from '../seller/sri/services/sri.service';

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

@Injectable()
export class PedidosService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Pedido) private readonly pedidoRepo: Repository<Pedido>,
    @InjectRepository(Tienda) private readonly tiendaRepo: Repository<Tienda>,
    private readonly sriService: SriService,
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
   * Crea los pedidos del carrito: uno por tienda, porque cada tienda factura por separado.
   * Todo ocurre en una transacción: se validan los productos con la regla del catálogo, se
   * descuenta el stock (bloqueando las filas) y se guarda una copia de precio e IVA por línea.
   */
  async crearPedidos(compradorId: string, dto: CrearPedidoDto) {
    // Se suman las líneas repetidas del mismo producto.
    const cantidades = new Map<string, number>();
    for (const item of dto.items) {
      cantidades.set(item.productoId, (cantidades.get(item.productoId) ?? 0) + item.cantidad);
    }

    return this.dataSource.transaction(async (manager) => {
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

      // Se descuenta el stock; si llega a 0, el producto queda AGOTADO (sigue aprobado).
      for (const producto of productos) {
        if (producto.stock === null || producto.stock === undefined) continue;
        producto.stock -= cantidades.get(producto.id) ?? 0;
        if (producto.stock === 0 && producto.estado === EstadoProducto.PUBLICADO) {
          producto.estado = EstadoProducto.AGOTADO;
        }
      }
      // Se guardan sin la tienda mapeada (no es una columna del producto).
      await manager.save(
        ProductoEntity,
        productos.map(({ tienda: _tienda, ...p }) => p),
      );

      const porTienda = new Map<string, ProductoConTienda[]>();
      for (const p of productos) {
        const lista = porTienda.get(p.tienda!.id) ?? [];
        lista.push(p);
        porTienda.set(p.tienda!.id, lista);
      }

      const ahoraIso = new Date().toISOString();
      const notaInicial = dto.notas?.trim() || undefined;
      const creados: Pedido[] = [];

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

        const historialInicial: EventoHistorialPedido[] = [
          {
            estado: 'PENDIENTE',
            fecha: ahoraIso,
            actor: 'comprador',
            ...(notaInicial ? { nota: notaInicial } : {}),
          },
        ];

        const pedido = await manager.save(
          manager.create(Pedido, {
            numeroPedido: await this.siguienteNumero(manager),
            tiendaId,
            compradorId,
            nombreCliente: dto.facturacion.nombre,
            identificacionCliente: dto.facturacion.identificacion,
            emailCliente: comprador.email,
            telefonoCliente: dto.facturacion.telefono,
            direccionEntrega: dto.facturacion.direccion,
            subtotal,
            descuento,
            montoIva,
            costoEnvio,
            total: redondear(subtotal - descuento + montoIva + costoEnvio),
            medioPago: dto.medioPago,
            estadoPedido: 'PENDIENTE',
            estadoPago: 'pendiente',
            notas: notaInicial ?? null,
            historialEstados: historialInicial,
          }),
        );
        for (const linea of lineas) linea.pedidoId = pedido.id;
        pedido.items = await manager.save(lineas);
        pedido.tienda = deTienda[0].tienda!;
        creados.push(pedido);
      }

      return { pedidos: creados.map((p) => this.aVista(p)) };
    });
  }

  async misPedidos(compradorId: string) {
    const pedidos = await this.pedidoRepo.find({
      where: { compradorId },
      relations: { items: true, tienda: true },
      order: { fechaCreacion: 'DESC' },
      take: 100,
    });
    return pedidos.map((p) => this.aVista(p));
  }

  async miPedido(compradorId: string, id: string) {
    const pedido = await this.pedidoRepo.findOne({
      where: { id, compradorId },
      relations: { items: true, tienda: true },
    });
    if (!pedido) throw new NotFoundException('Pedido no encontrado.');
    return this.aVista(pedido);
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
    return pedidos.map((p) => this.aVista(p));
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
      // Sin pasarela de pagos: al entregar, el vendedor ya cobró (efectivo) o verificó la transferencia.
      if (siguiente === 'COMPLETADO') {
        pedido.estadoPago = 'pagado';
      }
      await manager.save(pedido);

      if (siguiente === 'COMPLETADO') {
        await this.registrarLiquidacionComision(manager, pedido, tienda);
      }

      pedido.items = await manager.find(DetallePedido, { where: { pedidoId: id } });
      pedido.tienda = tienda;
      return { pedido, detalles: pedido.items };
    });

    const emisorFacturaCliente: EmisorFacturaCliente = /^\d{13}$/.test(tienda.ruc ?? '')
      ? 'COMERCIO'
      : 'PLATAFORMA_TERCEROS';

    let facturaSri = null;
    if (dto.estado === 'CONFIRMADO' && emisorFacturaCliente === 'PLATAFORMA_TERCEROS') {
      try {
        const resp = await this.sriService.emitirDesdePedido(usuarioId, pedido, detalles);
        facturaSri = resp.factura;
      } catch (error){
        console.error(
          `Error al emitri factura SRI para el pedido ${pedido.numeroPedido}:`,
          error,
        );
        // Si el SRI falla temporalmente, el pedido igual queda confirmado
        // y la factura se puede emitir luego desde Ventas y facturas.
      }
    }

    return {
      ...this.aVista(pedido),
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
        pedido.items = detalles;
        // No se carga con la consulta bloqueada: FOR UPDATE no admite el lado opcional de un JOIN.
        pedido.tienda = (await manager.findOne(Tienda, { where: { id: pedido.tiendaId } }))!;
        return { pedido, estadoPrevio, motivoLimpio };
      },
    );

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

    return {
      ...this.aVista(pedido),
      ...(notaCreditoSri ? { notaCreditoSri } : {}),
    };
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
  private aVista(p: Pedido) {
    return {
      id: p.id,
      numeroPedido: p.numeroPedido,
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
