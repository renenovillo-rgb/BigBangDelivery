import { PagosService } from '../pagos/pagos.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  Repository,
  type EntityManager,
  type FindOptionsSelect,
} from 'typeorm';
import { Tienda, type EstadoTienda } from '../../entities/tienda.entity';
import { Categoria } from '../../entities/categoria.entity';
import { Pedido } from '../../entities/pedido.entity';
import { SuscripcionVendedor } from '../../entities/suscripcion-vendedor.entity';
import { PlanSuscripcion } from '../../entities/plan-suscripcion.entity';
import { LiquidacionComision } from '../../entities/liquidacion-comision.entity';
import { User, type EstadoUsuario } from '../users/entities/user.entity';
import { DetallePedido } from '../../entities/detalle-pedido.entity';
import { reponerStock } from '../pedidos/inventario';
import { ProductoEntity, EstadoProducto, TipoItem } from '../seller/entities/product.entity';
import { hoyEnEcuador } from '../catalogo/catalogo-visibilidad';
import type { DecisionModeracion } from './dto/moderar-producto.dto';
import {
  AuditoriaAdmin,
  type AccionAuditoria,
  type EntidadAuditada,
} from '../../entities/auditoria-admin.entity';
import { EstadoHistoria, SolicitudHistoriaEntity } from '../seller/entities/solicitud-historia.entity';
import { EstadoSolicitud, SolicitudPerfilEntity } from '../seller/entities/solicitud-perfil.entity';
import { PerfilVendedorEntity } from '../seller/entities/perfil-vendedor.entity';
import PDFDocument from 'pdfkit';
import { SriService } from '../seller/sri/services/sri.service';
import path from 'path';
import * as fs from 'fs';
import { PenalizacionVendedor } from '../../entities/penalizacion-vendedor.entity';

const LIMITE_POR_DEFECTO = 100;
const LIMITE_MAXIMO = 500;
const OBSERVACIONES_MAX = 2000;

/** Estados que el administrador puede listar en la moderación de productos. */
export const ESTADOS_MODERACION = [
  EstadoProducto.PENDIENTE_REVISION,
  EstadoProducto.PUBLICADO,
  EstadoProducto.RECHAZADO,
] as const;
export type EstadoModeracion = (typeof ESTADOS_MODERACION)[number];

interface RegistroAuditoria {
  accion: AccionAuditoria;
  entidad: EntidadAuditada;
  entidadId: string;
  detalle?: Record<string, unknown>;
}

/** Proyección pública de usuario: nunca incluye hash, cédula ni tokens. */
const USUARIO_PUBLICO: FindOptionsSelect<User> = {
  id: true,
  nombres: true,
  apellidos: true,
  email: true,
  rol: true,
  estado: true,
  fechaCreacion: true,
};

const CAMPOS_PERFIL_PERMITIDOS = new Set([
  'telefono',
  'email',
  'identificacionFiscal',
  'direccionNegocio',
  'nombreComercial',
]);

@Injectable()
export class AdminPanelService {
  private readonly logger = new Logger(AdminPanelService.name);

  constructor(
    @InjectRepository(Tienda) private tiendaRepo: Repository<Tienda>,
    @InjectRepository(SolicitudHistoriaEntity)
    private historiaRepo: Repository<SolicitudHistoriaEntity>,
    @InjectRepository(Categoria) private categoriaRepo: Repository<Categoria>,
    @InjectRepository(Pedido) private pedidoRepo: Repository<Pedido>,
    @InjectRepository(SuscripcionVendedor) private suscripcionRepo: Repository<SuscripcionVendedor>,
    @InjectRepository(PlanSuscripcion) private planRepo: Repository<PlanSuscripcion>,
    @InjectRepository(LiquidacionComision)
    private comisionRepo: Repository<LiquidacionComision>,
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(AuditoriaAdmin) private auditoriaRepo: Repository<AuditoriaAdmin>,
    @InjectRepository(ProductoEntity) private productoRepo: Repository<ProductoEntity>,

    @InjectRepository(SolicitudPerfilEntity)
    private solicitudPerfilRepo: Repository<SolicitudPerfilEntity>,
    @InjectRepository(PerfilVendedorEntity)
    private perfilVendedorRepo: Repository<PerfilVendedorEntity>,
    private dataSource: DataSource,

    private readonly sriService: SriService,
    private readonly pagosService: PagosService,

    @InjectRepository(PenalizacionVendedor)
    private penalizacionRepo: Repository<PenalizacionVendedor>,
  ) {}

  // ───────────────────────── Utilidades ─────────────────────────

  private paginacion(page: number, limit: number): { skip: number; take: number } {
    const p = Number.isSafeInteger(page) && page >= 1 ? page : 1;
    const l =
      Number.isSafeInteger(limit) && limit >= 1 ? Math.min(limit, LIMITE_MAXIMO) : LIMITE_POR_DEFECTO;
    return { skip: (p - 1) * l, take: l };
  }

  /**
   * Guarda la acción en la bitácora (tabla auditoria_admin). Con `manager` se escribe dentro
   * de la misma transacción que el cambio: si la auditoría falla, el cambio no se aplica.
   * Solo IDs y datos de la acción, nunca datos personales del afectado.
   */
  private async auditar(
    adminId: string,
    registro: RegistroAuditoria,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager ? manager.getRepository(AuditoriaAdmin) : this.auditoriaRepo;
    await repo.save(
      repo.create({
        adminId,
        accion: registro.accion,
        entidad: registro.entidad,
        entidadId: registro.entidadId,
        detalle: registro.detalle ?? {},
      }),
    );
    this.logger.log(
      JSON.stringify({ evento: 'ADMIN_AUDIT', adminId, ...registro }),
    );
  }

  /** Productos PUBLICADOS de una tienda: los que el cambio de estado oculta o vuelve a mostrar. */
  private contarPublicadosDeTienda(manager: EntityManager, vendedorUsuarioId: string) {
    return manager
      .getRepository(ProductoEntity)
      .createQueryBuilder('p')
      .innerJoin('p.vendedor', 'pv')
      .where('pv.usuarioId = :usuarioId', { usuarioId: vendedorUsuarioId })
      .andWhere('p.estado = :estado', { estado: EstadoProducto.PUBLICADO })
      .getCount();
  }

  private contarPublicadosDeCategoria(manager: EntityManager, categoriaId: string) {
    return manager.getRepository(ProductoEntity).count({
      where: { categoriaId, estado: EstadoProducto.PUBLICADO },
    });
  }

  private esViolacionUnica(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    const e = error as { code?: unknown; driverError?: { code?: unknown } };
    return e.code === '23505' || e.driverError?.code === '23505';
  }

  /** Tienda + vendedor con datos mínimos (nunca el User completo). */
  private tiendasConVendedor() {
    return this.tiendaRepo
      .createQueryBuilder('t')
      .leftJoin('t.vendedor', 'v')
      .addSelect(['v.id', 'v.nombres', 'v.apellidos', 'v.email']);
  }

  private obtenerTiendaConVendedor(id: string): Promise<Tienda | null> {
    return this.tiendasConVendedor().where('t.id = :id', { id }).getOne();
  }


  async emitirSriComision(id: string) {
    const comision = await this.comisionRepo.findOne({
      where: { id },
      relations: { tienda: true, pedido: true },
    });
    if (!comision) {
      throw new NotFoundException(`Liquidación con ID ${id} no encontrada`);
    }
    if (
      comision.facturaSriId &&
      ['AUTORIZADA', 'FIRMADA', 'RECIBIDA'].includes(comision.sriEstado ?? '')
    ) {
      throw new ConflictException(
        `Esta comisión ya tiene una factura SRI en estado ${comision.sriEstado}.`,
      );
    }

    const resultado = await this.sriService.emitirFacturaComision({
      clienteRuc: comision.tienda.ruc,
      clienteRazonSocial: comision.tienda.nombreComercial,
      clienteEmail: comision.tienda.emailComercial,
      numeroPedido: comision.pedido?.numeroPedido ?? comision.pedidoId,
      numeroFacturaPlataforma: comision.numeroFacturaPlataforma,
      montoComision: Number(comision.montoComision),
      tarifaIva: 0, // Cambia a 15 si la comisión grava IVA 15%
      pedidoId: comision.pedidoId,
    });

    await this.comisionRepo.update(id, {
      facturaSriId: resultado.factura.id,
      sriNumeroFactura: resultado.factura.numeroFactura,
      sriClaveAcceso: resultado.factura.claveAcceso,
      sriEstado: resultado.factura.estadoSri,
    });

    return resultado;
  }

async generarRideComision(id: string) {
  const comision = await this.comisionRepo.findOne({ where: { id } });
  if (!comision || !comision.facturaSriId) {
    throw new NotFoundException('Esta comisión aún no tiene una factura SRI emitida.');
  }
  return this.sriService.generarRidePorId(comision.facturaSriId);
}

  // ───────────────────────── Dashboard ─────────────────────────

  async getDashboardStats() {
    const [totalUsuarios, tiendasPendientes, historiasPendientes, totalPedidos, productosPendientes] =
      await Promise.all([
        this.userRepo.count(),
        this.tiendaRepo.count({ where: { estado: 'pendiente' } }),
        this.historiaRepo.count({ where: { estado: EstadoHistoria.EN_REVISION } }),
        this.pedidoRepo.count(),
        this.productoRepo.count({ where: { estado: EstadoProducto.PENDIENTE_REVISION } }),
      ]);
    return {
      totalUsuarios,
      tiendasPendientes,
      historiasPendientes,
      totalPedidos,
      productosPendientes,
    };
  }

  // ───────────────────────── Tiendas ─────────────────────────

  async getTiendas(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.tiendasConVendedor().orderBy('t.id', 'ASC').skip(skip).take(take).getMany();
  }

  /**
   * Cambia el estado de la tienda. No toca sus productos: la regla del catálogo
   * (aplicarFiltroCatalogoPublico) oculta los de tiendas no aprobadas, así que al
   * reactivarla vuelven a verse sin que el vendedor tenga que publicarlos de nuevo.
   */
  async updateEstadoTienda(id: string, estado: EstadoTienda, adminId: string, motivo?: string) {
    const motivoLimpio = motivo?.trim() || undefined;
    if (estado === 'suspendido' && !motivoLimpio) {
      throw new BadRequestException('Debe indicar el motivo de la suspensión');
    }

    const productosPublicados = await this.dataSource.transaction(async (manager) => {
      const tienda = await manager.findOne(Tienda, {
        where: { id },
        select: { id: true, estado: true, vendedorId: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!tienda) {
        throw new NotFoundException(`Tienda con ID ${id} no encontrada`);
      }

      await manager.update(Tienda, id, { estado });

      let suscripcionCreadaId: string | undefined;
      if (estado === 'aprobado') {
        const activa = await manager.findOne(SuscripcionVendedor, {
          where: { tiendaId: id, estado: 'activa' },
        });
        if (!activa) {
          const planBasico =
            (await manager.findOne(PlanSuscripcion, {
              where: { nombre: 'Básico', activo: true },
            })) ??
            (await manager.findOne(PlanSuscripcion, {
              where: { activo: true },
              order: { precioMensual: 'ASC' },
            }));
          if (planBasico) {
            const inicio = new Date();
            const dias = planBasico.duracionDias > 0 ? planBasico.duracionDias : 30;
            const fin = new Date(inicio.getTime() + dias * 86_400_000);
            const nuevaSuscripcion = await manager.save(
              manager.create(SuscripcionVendedor, {
                tiendaId: id,
                planId: planBasico.id,
                fechaInicio: inicio,
                fechaFin: fin,
                estado: 'activa',
              }),
            );
            suscripcionCreadaId = nuevaSuscripcion.id;
          }
        }
      }

      const publicados = await this.contarPublicadosDeTienda(manager, tienda.vendedorId);
      await this.auditar(
        adminId,
        {
          accion: 'TIENDA_ESTADO',
          entidad: 'tienda',
          entidadId: id,
          detalle: {
            estadoAnterior: tienda.estado,
            estado,
            productosPublicados: publicados,
            ...(suscripcionCreadaId ? { suscripcionAsignadaId: suscripcionCreadaId } : {}),
            ...(motivoLimpio ? { motivo: motivoLimpio } : {}),
          },
        },
        manager,
      );
      return publicados;
    });

    const tienda = await this.obtenerTiendaConVendedor(id);
    return { ...tienda, productosPublicados };
  }

  // ───────────────────────── Historias / Moderación ─────────────────────────

  async getHistorias(page = 1, limit = LIMITE_POR_DEFECTO) {
  const { skip, take } = this.paginacion(page, limit);
  return this.historiaRepo.find({
    relations: { producto: true, vendedor: true },
    order: { fechaCreacion: 'DESC' },
    skip,
    take,
  });
}

  async moderarHistoria(
    id: string,
    estado: EstadoHistoria,
    observacionesAdmin: string | undefined,
    adminId: string,
  ) {
    const observaciones = observacionesAdmin?.trim();
    if (observaciones && observaciones.length > OBSERVACIONES_MAX) {
      throw new BadRequestException(
        `Las observaciones no pueden superar ${OBSERVACIONES_MAX} caracteres`,
      );
    }
    if (estado === EstadoHistoria.RECHAZADA && !observaciones) {
  throw new BadRequestException('Debe indicar el motivo del rechazo');
}

    const res = await this.historiaRepo.update(id, {
      estado,
      ...(observaciones ? { observacionesAdmin: observaciones } : {}),
    });
    if (!res.affected) {
      throw new NotFoundException(`Historia con ID ${id} no encontrada`);
    }
    await this.auditar(adminId, {
      accion: 'HISTORIA_MODERADA',
      entidad: 'historia',
      entidadId: id,
      detalle: { estado, ...(observaciones ? { observaciones } : {}) },
    });
    return this.historiaRepo.findOne({ where: { id } });
  }

  // ───────────────────────── Categorías ─────────────────────────

  async getCategorias(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.categoriaRepo.find({ order: { id: 'ASC' }, skip, take });
  }

  async crearCategoria(
    data: { nombre: string; descripcion?: string; icono?: string },
    adminId: string,
  ) {
    try {
      const cat = this.categoriaRepo.create({
        nombre: data.nombre.trim(),
        descripcion: data.descripcion,
        icono: data.icono,
      });
      const guardada = await this.categoriaRepo.save(cat);
      await this.auditar(adminId, {
        accion: 'CATEGORIA_CREADA',
        entidad: 'categoria',
        entidadId: guardada.id,
        detalle: { nombre: guardada.nombre },
      });
      return guardada;
    } catch (error) {
      if (this.esViolacionUnica(error)) {
        throw new ConflictException('Ya existe una categoría con ese nombre');
      }
      throw error;
    }
  }

  async updateCategoria(
    id: string,
    data: { nombre?: string; descripcion?: string; icono?: string; activa?: boolean },
    adminId: string,
  ) {
    // Lista blanca explícita: nunca se pasa el DTO completo al ORM.
    const cambios: { nombre?: string; descripcion?: string; icono?: string; activa?: boolean } = {};
    if (data.nombre !== undefined) cambios.nombre = data.nombre.trim();
    if (data.descripcion !== undefined) cambios.descripcion = data.descripcion;
    if (data.icono !== undefined) cambios.icono = data.icono;
    if (data.activa !== undefined) cambios.activa = data.activa;

    if (Object.keys(cambios).length === 0) {
      throw new BadRequestException('Debe enviar al menos un campo a actualizar');
    }

    let productosPublicados: number | undefined;
    try {
      productosPublicados = await this.dataSource.transaction(async (manager) => {
        const res = await manager.update(Categoria, id, cambios);
        if (!res.affected) {
          throw new NotFoundException(`Categoría con ID ${id} no encontrada`);
        }
        // Solo interesa el conteo cuando cambia la visibilidad de sus productos.
        const publicados =
          cambios.activa !== undefined
            ? await this.contarPublicadosDeCategoria(manager, id)
            : undefined;
        await this.auditar(
          adminId,
          {
            accion: 'CATEGORIA_ACTUALIZADA',
            entidad: 'categoria',
            entidadId: id,
            detalle: {
              campos: Object.keys(cambios),
              ...(cambios.activa !== undefined ? { activa: cambios.activa } : {}),
              ...(publicados !== undefined ? { productosPublicados: publicados } : {}),
            },
          },
          manager,
        );
        return publicados;
      });
    } catch (error) {
      if (this.esViolacionUnica(error)) {
        throw new ConflictException('Ya existe una categoría con ese nombre');
      }
      throw error;
    }
    const categoria = await this.categoriaRepo.findOne({ where: { id } });
    return productosPublicados !== undefined ? { ...categoria, productosPublicados } : categoria;
  }

  // ───────────────────────── Usuarios ─────────────────────────

  async getUsuarios(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.userRepo.find({
      select: USUARIO_PUBLICO,
      order: { fechaCreacion: 'DESC' },
      skip,
      take,
    });
  }

  async updateEstadoUsuario(id: string, estado: EstadoUsuario, adminActualId: string) {
    if (id === adminActualId && estado !== 'activo') {
      throw new ForbiddenException(
        'No puedes suspender o desactivar tu propia cuenta de administrador',
      );
    }

    const resultado = await this.dataSource.transaction(async (manager) => {
      // Lock de la fila: evita TOCTOU entre la verificación de rol y la actualización.
      const usuario = await manager.findOne(User, {
        where: { id },
        select: { id: true, rol: true, estado: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!usuario) {
        throw new NotFoundException(`Usuario con ID ${id} no encontrado`);
      }
      if (usuario.rol === 'administrador' && estado !== 'activo') {
        throw new ForbiddenException(
          'No se puede suspender una cuenta con rol de administrador desde este panel',
        );
      }

      await manager.update(User, id, { estado });
      await this.auditar(
        adminActualId,
        {
          accion: 'USUARIO_ESTADO',
          entidad: 'usuario',
          entidadId: id,
          detalle: { estadoAnterior: usuario.estado, estado },
        },
        manager,
      );
      return manager.findOne(User, { where: { id }, select: USUARIO_PUBLICO });
    });

    return resultado;
  }

  // ───────────────────────── Pedidos ─────────────────────────

  /** Listado con datos mínimos: sin identificación, correo, teléfono ni dirección del cliente. */
  async getPedidos(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.pedidoRepo
      .createQueryBuilder('p')
      .select([
        'p.id',
        'p.numeroPedido',
        'p.tiendaId',
        'p.compradorId',
        'p.nombreCliente',
        'p.subtotal',
        'p.montoIva',
        'p.costoEnvio',
        'p.descuento',
        'p.total',
        'p.medioPago',
        'p.estadoPedido',
        'p.estadoPago',
        'p.historialEstados',
        'p.fechaCreacion',
        'p.fechaActualizacion',
      ])
      .leftJoinAndSelect('p.tienda', 't')
      .leftJoin('p.comprador', 'c')
      .addSelect(['c.id', 'c.nombres', 'c.apellidos'])
      .orderBy('p.fechaCreacion', 'DESC')
      .addOrderBy('p.id', 'ASC')
      .skip(skip)
      .take(take)
      .getMany();
  }

  async cancelarPedido(id: string, adminId: string) {
    const resultado = await this.dataSource.transaction(async (manager) => {
      const pedido = await manager.findOne(Pedido, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!pedido) {
        throw new NotFoundException(`Pedido con ID ${id} no encontrado`);
      }
      if (pedido.estadoPedido === 'CANCELADO') {
        throw new BadRequestException('El pedido ya se encuentra cancelado');
      }
      if (pedido.estadoPedido === 'COMPLETADO') {
        throw new BadRequestException('No se puede cancelar un pedido que ya fue completado');
      }

      const estadoAnterior = pedido.estadoPedido;
      const requiereReembolso = pedido.estadoPago === 'pagado';
      const historialPrevio = Array.isArray(pedido.historialEstados)
        ? [...pedido.historialEstados]
        : [];
      historialPrevio.push({
        estado: 'CANCELADO',
        fecha: new Date().toISOString(),
        actor: 'admin',
        nota: 'Cancelado desde el panel de administración.',
      });
      pedido.estadoPedido = 'CANCELADO';
      pedido.canceladoPor = 'admin';
      pedido.historialEstados = historialPrevio;
      await manager.save(pedido);

      const detalles = await manager.find(DetallePedido, { where: { pedidoId: id } });
      const productosRepuestos = await reponerStock(manager, detalles);

      await this.auditar(
        adminId,
        {
          accion: 'PEDIDO_CANCELADO',
          entidad: 'pedido',
          entidadId: id,
          detalle: { requiereReembolso, productosRepuestos, estadoAnterior },
        },
        manager,
      );

      return {
        message: 'Pedido cancelado y stock devuelto exitosamente',
        requiereReembolso,
        productosRepuestos,
        estadoAnterior,
        detalles,
        pedidoCompleto: pedido,
        pedido: {
          id: pedido.id,
          numeroPedido: pedido.numeroPedido,
          estadoPedido: pedido.estadoPedido,
          estadoPago: pedido.estadoPago,
          total: pedido.total,
        },
      };
    });

    // Emitir Nota de Crédito SRI si el pedido ya pudo haber sido facturado
    if (['CONFIRMADO', 'EN_PREPARACION', 'LISTO'].includes(resultado.estadoAnterior)) {
      try {
        await this.sriService.emitirNotaCreditoDesdePedido(
          resultado.pedidoCompleto,
          'Pedido cancelado desde el panel de administración.',
          resultado.detalles,
        );
      } catch (error) {
        this.logger.error(`Error al emitir Nota de Crédito del pedido ${id}:`, error);
      }
    }

    // Diagrama 4.2: liberar la preautorización o anular el cobro. Si falla, el cron lo reintenta.
    try {
      await this.pagosService.cerrarFinanciero(id);
      const actualizado = await this.dataSource.manager.findOne(Pedido, {
        where: { id },
        select: { id: true, estadoPago: true },
      });
      if (actualizado) resultado.pedido.estadoPago = actualizado.estadoPago;
    } catch (error) {
      this.logger.error(`Cierre financiero pendiente del pedido ${id}:`, error);
    }

    return {
      message: resultado.message,
      requiereReembolso: resultado.requiereReembolso,
      pedido: resultado.pedido,
    };
  }

  // ───────────────────────── Moderación de productos ─────────────────────────

  /**
   * Productos para moderar, con su vendedor y tienda. Los pendientes salen del más
   * antiguo al más reciente (cola de revisión); el resto, del más reciente.
   */
  async getProductosModeracion(
    estado: EstadoModeracion = EstadoProducto.PENDIENTE_REVISION,
    page = 1,
    limit = LIMITE_POR_DEFECTO,
  ) {
    const { skip, take } = this.paginacion(page, limit);
    const orden = estado === EstadoProducto.PENDIENTE_REVISION ? 'ASC' : 'DESC';
    return this.productoRepo
      .createQueryBuilder('p')
      .innerJoin('p.vendedor', 'pv')
      .addSelect(['pv.id', 'pv.nombreComercial', 'pv.nombreCompleto'])
      .leftJoinAndMapOne('p.tienda', Tienda, 't', 't.vendedorId = pv.usuarioId')
      .where('p.estado = :estado', { estado })
      .orderBy('p.fechaActualizacion', orden)
      .addOrderBy('p.id', 'ASC')
      .skip(skip)
      .take(take)
      .getMany();
  }

  /**
   * Aprobar publica un producto en revisión. Rechazar devuelve al vendedor uno en revisión,
   * o retira del catálogo uno ya publicado; en ambos casos exige un motivo que ve el vendedor.
   */
  async moderarProducto(
    id: string,
    decision: DecisionModeracion,
    motivo: string | undefined,
    adminId: string,
  ) {
    const motivoLimpio = motivo?.trim() || undefined;
    if (decision === 'RECHAZAR' && !motivoLimpio) {
      throw new BadRequestException('Debe indicar el motivo del rechazo');
    }

    return this.dataSource.transaction(async (manager) => {
      const producto = await manager.findOne(ProductoEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!producto) {
        throw new NotFoundException(`Producto con ID ${id} no encontrado`);
      }

      const estadoAnterior = producto.estado;
      if (decision === 'APROBAR') {
        if (estadoAnterior !== EstadoProducto.PENDIENTE_REVISION) {
          throw new ConflictException('Solo se pueden aprobar productos que están en revisión');
        }
        if (
          producto.tipo === TipoItem.PERECIBLE &&
          producto.fechaCaducidad &&
          producto.fechaCaducidad < hoyEnEcuador()
        ) {
          throw new BadRequestException(
            'No se puede aprobar un producto perecible vencido. Recházalo para que el vendedor actualice la fecha.',
          );
        }
        producto.estado = EstadoProducto.PUBLICADO;
        producto.motivoRechazo = null as unknown as string;
      } else {
        const rechazable: EstadoProducto[] = [
          EstadoProducto.PENDIENTE_REVISION,
          EstadoProducto.PUBLICADO,
          EstadoProducto.AGOTADO,
        ];
        if (!rechazable.includes(estadoAnterior)) {
          throw new ConflictException(
            'Solo se pueden rechazar productos en revisión o retirar productos publicados',
          );
        }
        producto.estado = EstadoProducto.RECHAZADO;
        producto.motivoRechazo = motivoLimpio!;
        producto.pausado = false;
      }
      producto.revisadoPor = adminId;
      producto.fechaRevision = new Date();
      const guardado = await manager.save(producto);

      await this.auditar(
        adminId,
        {
          accion: 'PRODUCTO_MODERADO',
          entidad: 'producto',
          entidadId: id,
          detalle: {
            decision,
            estadoAnterior,
            estado: guardado.estado,
            ...(motivoLimpio ? { motivo: motivoLimpio } : {}),
          },
        },
        manager,
      );
      return guardado;
    });
  }

  // ───────────────────────── Auditoría ─────────────────────────

  /** Bitácora de acciones, la más reciente primero, con el nombre del administrador que actuó. */
  async getAuditoria(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.auditoriaRepo
      .createQueryBuilder('a')
      .leftJoin('a.admin', 'adm')
      .addSelect(['adm.id', 'adm.nombres', 'adm.apellidos'])
      .orderBy('a.fecha', 'DESC')
      .addOrderBy('a.id', 'ASC')
      .skip(skip)
      .take(take)
      .getMany();
  }

  // ───────────────────────── Suscripciones ─────────────────────────

  async getSuscripciones(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    const [suscripciones, planes] = await Promise.all([
      this.suscripcionRepo.find({
        relations: { tienda: true },
        order: { id: 'ASC' },
        skip,
        take,
      }),
      this.planRepo.find(),
    ]);
    const planPorId = new Map(planes.map((pl) => [pl.id, pl]));
    return suscripciones.map((sub) => ({
      ...sub,
      plan: planPorId.get(sub.planId),
    }));
  }

  // ───────────────────────── Comisiones y Facturas ─────────────────────────

  private formatearComision(item: LiquidacionComision) {
    return {
      id: item.id,
      numeroFacturaPlataforma: item.numeroFacturaPlataforma,
      pedidoId: item.pedidoId,
      tiendaId: item.tiendaId,
      montoBrutoPedido: item.montoBrutoPedido,
      porcentajeComision: item.porcentajeComision,
      montoComision: item.montoComision,
      montoPenalizaciones: item.montoPenalizaciones ?? 0,
      montoNetoComercio: item.montoNetoComercio,
      emisorFacturaCliente: item.emisorFacturaCliente,
      estadoLiquidacion: item.estadoLiquidacion,
      fechaEmision: item.fechaEmision,
      fechaLiquidacion: item.fechaLiquidacion,
      facturaSriId: item.facturaSriId ?? null,
      sriNumeroFactura: item.sriNumeroFactura ?? null,
      sriClaveAcceso: item.sriClaveAcceso ?? null,
      sriEstado: item.sriEstado ?? null,
      tienda: item.tienda
        ? {
            id: item.tienda.id,
            nombreComercial: item.tienda.nombreComercial,
            ruc: item.tienda.ruc,
            emailComercial: item.tienda.emailComercial,
            telefono: item.tienda.telefono,
            direccion: item.tienda.direccion,
          }
        : undefined,
      pedido: item.pedido
        ? {
            id: item.pedido.id,
            numeroPedido: item.pedido.numeroPedido,
            subtotal: item.pedido.subtotal,
            descuento: item.pedido.descuento,
            montoIva: item.pedido.montoIva,
            costoEnvio: item.pedido.costoEnvio,
            total: item.pedido.total,
            medioPago: item.pedido.medioPago,
            estadoPedido: item.pedido.estadoPedido,
            estadoPago: item.pedido.estadoPago,
            fechaCreacion: item.pedido.fechaCreacion,
          }
        : undefined,
    };
  }

  async getComisiones(page = 1, limit = 200) {
    const { skip, take } = this.paginacion(page, limit);
    const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

    const [items, rawTotals, rawPenalizaciones] = await Promise.all([
      this.comisionRepo.find({
        relations: { tienda: true, pedido: true },
        order: { fechaEmision: 'DESC' },
        skip,
        take,
      }),
      this.comisionRepo
        .createQueryBuilder('lc')
        .select('COALESCE(SUM(lc.montoBrutoPedido), 0)', 'totalBruto')
        .addSelect('COALESCE(SUM(lc.montoComision), 0)', 'totalComisiones')
        .addSelect('COALESCE(SUM(lc.montoNetoComercio), 0)', 'totalNeto')
        .addSelect(
          `COALESCE(SUM(CASE WHEN lc.estadoLiquidacion = 'PENDIENTE' THEN lc.montoNetoComercio ELSE 0 END), 0)`,
          'pendienteNeto',
        )
        .addSelect(
          `COALESCE(SUM(CASE WHEN lc.estadoLiquidacion = 'LIQUIDADO' THEN lc.montoNetoComercio ELSE 0 END), 0)`,
          'liquidadoNeto',
        )
        .addSelect('COUNT(*)', 'cantidadTotal')
        .addSelect(
          `COUNT(*) FILTER (WHERE lc.estadoLiquidacion = 'PENDIENTE')`,
          'cantidadPendientes',
        )
        .addSelect(
          `COUNT(*) FILTER (WHERE lc.estadoLiquidacion = 'LIQUIDADO')`,
          'cantidadLiquidadas',
        )
        .getRawOne<{
          totalBruto: string;
          totalComisiones: string;
          totalNeto: string;
          pendienteNeto: string;
          liquidadoNeto: string;
          cantidadTotal: string;
          cantidadPendientes: string;
          cantidadLiquidadas: string;
        }>(),
      this.penalizacionRepo
        .createQueryBuilder('pv')
        .select('pv.tiendaId', 'tiendaId')
        .addSelect('COALESCE(SUM(pv.monto), 0)', 'totalPendiente')
        .where('pv.estado = :estado', { estado: 'PENDIENTE_DESCUENTO' })
        .groupBy('pv.tiendaId')
        .getRawMany<{ tiendaId: string; totalPendiente: string }>(),
    ]);

    const pendientesPorTienda = new Map<string, number>(
      rawPenalizaciones.map((p) => [p.tiendaId, redondear(Number(p.totalPendiente ?? 0))]),
    );

    return {
      resumen: {
        totalBrutoVendido: redondear(Number(rawTotals?.totalBruto ?? 0)),
        totalComisionesPlataforma: redondear(Number(rawTotals?.totalComisiones ?? 0)),
        totalNetoComercios: redondear(Number(rawTotals?.totalNeto ?? 0)),
        totalPendienteLiquidar: redondear(Number(rawTotals?.pendienteNeto ?? 0)),
        totalLiquidado: redondear(Number(rawTotals?.liquidadoNeto ?? 0)),
        cantidadLiquidaciones: Number(rawTotals?.cantidadTotal ?? 0),
        cantidadPendientes: Number(rawTotals?.cantidadPendientes ?? 0),
        cantidadLiquidadas: Number(rawTotals?.cantidadLiquidadas ?? 0),
      },
      items: items.map((item) => ({
        ...this.formatearComision(item),
        penalizacionesPendientesTienda: pendientesPorTienda.get(item.tiendaId) ?? 0,
      })),
    };
  }

  async liquidarComision(id: string, adminId: string) {
    const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

    const actualizada = await this.dataSource.transaction(async (manager) => {
      const comision = await manager.findOne(LiquidacionComision, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!comision) {
        throw new NotFoundException(`Liquidación de comisión con ID ${id} no encontrada`);
      }
      if (comision.estadoLiquidacion === 'LIQUIDADO') {
        throw new ConflictException('Esta liquidación ya fue marcada como liquidada.');
      }

      const pendientes = await manager.find(PenalizacionVendedor, {
        where: { tiendaId: comision.tiendaId, estado: 'PENDIENTE_DESCUENTO' },
        order: { fechaCreacion: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });

      let disponible = redondear(Number(comision.montoNetoComercio));
      let totalPenalizaciones = 0;
      const penalizacionesAplicadasIds: string[] = [];

      for (const penalizacion of pendientes) {
        const monto = redondear(Number(penalizacion.monto));
        if (monto <= disponible) {
          penalizacion.estado = 'APLICADA';
          await manager.save(penalizacion);
          disponible = redondear(disponible - monto);
          totalPenalizaciones = redondear(totalPenalizaciones + monto);
          penalizacionesAplicadasIds.push(penalizacion.id);
        }
      }

      comision.montoPenalizaciones = totalPenalizaciones;
      comision.montoNetoComercio = disponible;
      comision.estadoLiquidacion = 'LIQUIDADO';
      comision.fechaLiquidacion = new Date();
      await manager.save(comision);

      await this.auditar(
        adminId,
        {
          accion: 'COMISION_LIQUIDADA',
          entidad: 'comision',
          entidadId: id,
          detalle: {
            numeroFacturaPlataforma: comision.numeroFacturaPlataforma,
            pedidoId: comision.pedidoId,
            tiendaId: comision.tiendaId,
            montoComision: comision.montoComision,
            montoPenalizaciones: totalPenalizaciones,
            penalizacionesAplicadasIds,
            montoNetoComercio: comision.montoNetoComercio,
          },
        },
        manager,
      );

      return manager.findOneOrFail(LiquidacionComision, {
        where: { id },
        relations: { tienda: true, pedido: true },
      });
    });

    return this.formatearComision(actualizada);
  }

    async getSolicitudesPerfil(page = 1, limit = LIMITE_POR_DEFECTO) {
      const { skip, take } = this.paginacion(page, limit);
      return this.solicitudPerfilRepo.find({
        relations: { vendedor: true },
        order: { fechaCreacion: 'DESC' },
        skip,
        take,
      });
    }

    async moderarSolicitudPerfil(
    id: string,
    estado: EstadoSolicitud.APROBADA | EstadoSolicitud.RECHAZADA,
    respuestaAdmin: string | undefined,
    adminId: string,
  ) {
    const respuesta = respuestaAdmin?.trim();
    if (respuesta && respuesta.length > OBSERVACIONES_MAX) {
      throw new BadRequestException(
        `La respuesta no puede superar ${OBSERVACIONES_MAX} caracteres`,
      );
    }
    if (estado === EstadoSolicitud.RECHAZADA && !respuesta) {
      throw new BadRequestException('Debe indicar el motivo del rechazo');
    }

    const solicitud = await this.dataSource.transaction(async (manager) => {
      const sol = await manager.findOne(SolicitudPerfilEntity, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!sol) {
        throw new NotFoundException(`Solicitud con ID ${id} no encontrada`);
      }
      if (sol.estado !== EstadoSolicitud.PENDIENTE) {
        throw new BadRequestException('Esta solicitud ya fue revisada');
      }

      if (estado === EstadoSolicitud.APROBADA) {
        if (!CAMPOS_PERFIL_PERMITIDOS.has(sol.campoAModificar)) {
          throw new BadRequestException(
            `Campo no permitido: ${sol.campoAModificar}`,
          );
        }
        await manager.update(PerfilVendedorEntity, sol.vendedorId, {
          [sol.campoAModificar]: sol.nuevoValor,
        });
      }

      await manager.update(SolicitudPerfilEntity, id, {
        estado,
        ...(respuesta ? { respuestaAdmin: respuesta } : {}),
      });

      return sol;
    });

    await this.auditar(adminId, {
      accion: 'PERFIL_SOLICITUD_MODERADA' as AccionAuditoria,
      entidad: 'solicitud_perfil' as EntidadAuditada,
      entidadId: id,
      detalle: {
        estado,
        campo: solicitud.campoAModificar,
        ...(respuesta ? { respuestaAdmin: respuesta } : {}),
      },
    });

    return this.solicitudPerfilRepo.findOne({
      where: { id },
      relations: { vendedor: true },
    });
  }

  async generarPdfComision(id: string): Promise<{ buffer: Buffer; filename: string }> {
  const comision = await this.comisionRepo.findOne({
    where: { id },
    relations: { tienda: true, pedido: true },
  });

  if (!comision) {
    throw new NotFoundException(`Liquidación con ID ${id} no encontrada`);
  }

  const fmtFecha = (d: Date | string | null | undefined) => {
    if (!d) return '—';
    return new Intl.DateTimeFormat('es-EC', {
      timeZone: 'America/Guayaquil',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(d));
  };

  const money = (n: number | string) => `$${Number(n).toFixed(2)}`;
  const esLiquidado = comision.estadoLiquidacion === 'LIQUIDADO';

  // Ruta segura del logo en backend/assets/logo.jpg (o .png)
  const logoCandidates = [
    path.join(process.cwd(), 'assets', 'logo.jpg'),
    path.join(process.cwd(), 'assets', 'logo.png'),
  ];
  const logoPath = logoCandidates.find((p) => fs.existsSync(p));

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 40, bottom: 0, left: 40, right: 40 },});
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Paleta BigBan
    const GREEN_DARK = '#2F3A2F';
    const GREEN_ACCENT = '#4A6B4E';
    const GREEN_SOFT = '#EBF2EA';
    const BEIGE = '#F7F5EC';
    const BORDER = '#D2DBD0';
    const MUTED = '#5E6C5E';
    const AMBER_BG = '#FEF3C7';
    const AMBER_TEXT = '#92400E';

    const pageW = doc.page.width;
    const left = 40;
    const right = pageW - 40;
    const contentW = right - left; // 515pt en A4

    // Franja superior decorativa
    doc.rect(0, 0, pageW, 8).fill(GREEN_ACCENT);

    // --- CABECERA ---
    let y = 32;
    if (logoPath) {
      doc.image(logoPath, left, y, { fit: [165, 48] });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(MUTED)
        .text('Fundación Horizonte Sostenible · Cuenca, Ecuador', left, y + 52);
    } else {
      doc
        .font('Helvetica-Bold')
        .fontSize(19)
        .fillColor(GREEN_DARK)
        .text('BigBan', left, y + 4);
      doc
        .font('Helvetica-Bold')
        .fontSize(10.5)
        .fillColor(GREEN_ACCENT)
        .text('Fundación Horizonte Sostenible', left, y + 26);
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(MUTED)
        .text('Plataforma de comercio y delivery · Cuenca, Ecuador', left, y + 42);
    }

    // Recuadro derecho: título del comprobante y estado
    const boxW = 205;
    const boxX = right - boxW;
    doc.roundedRect(boxX, y, boxW, 68, 6).fillAndStroke(BEIGE, BORDER);
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(GREEN_ACCENT)
      .text('LIQUIDACIÓN DE COMISIÓN', boxX + 12, y + 10, {
        width: boxW - 24,
        align: 'right',
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(14)
      .fillColor(GREEN_DARK)
      .text(`N° ${comision.numeroFacturaPlataforma}`, boxX + 12, y + 23, {
        width: boxW - 24,
        align: 'right',
      });

    // Badge de estado
    const badgeW = esLiquidado ? 82 : 80;
    const badgeX = right - 12 - badgeW;
    const badgeY = y + 43;
    doc
      .roundedRect(badgeX, badgeY, badgeW, 17, 4)
      .fill(esLiquidado ? '#DCFCE7' : AMBER_BG);
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(esLiquidado ? '#166534' : AMBER_TEXT)
      .text(esLiquidado ? 'LIQUIDADO' : 'PENDIENTE', badgeX, badgeY + 5, {
        width: badgeW,
        align: 'center',
      });

    y += 88;

    // --- DOS COLUMNAS: EMISOR / COMERCIO ---
    const colGap = 14;
    const colW = (contentW - colGap) / 2;
    const cardH = 82;

    // Tarjeta Emisor
    doc.roundedRect(left, y, colW, cardH, 6).fillAndStroke('#FFFFFF', BORDER);
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(GREEN_ACCENT)
      .text('EMISOR (PLATAFORMA)', left + 12, y + 11);
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(GREEN_DARK)
      .text('BigBan · Fundación Horizonte Sostenible', left + 12, y + 25, {
        width: colW - 24,
      });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(MUTED)
      .text('Comprobante interno de comisión tecnológica', left + 12, y + 42, {
        width: colW - 24,
      })
      .text('Cuenca, Ecuador', left + 12, y + 56, { width: colW - 24 });

    // Tarjeta Comercio
    const col2X = left + colW + colGap;
    doc.roundedRect(col2X, y, colW, cardH, 6).fillAndStroke('#FFFFFF', BORDER);
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text('COMERCIO / VENDEDOR', col2X + 12, y + 11);
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(GREEN_DARK)
      .text(comision.tienda?.nombreComercial ?? 'Comercio afiliado', col2X + 12, y + 25, {
        width: colW - 24,
      });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(MUTED)
      .text(`RUC / ID: ${comision.tienda?.ruc ?? '—'}`, col2X + 12, y + 42, {
        width: colW - 24,
      })
      .text(
        `${comision.tienda?.emailComercial ?? '—'} · ${comision.tienda?.direccion ?? ''}`,
        col2X + 12,
        y + 56,
        { width: colW - 24 },
      );

    y += cardH + 14;

    // --- BARRA DE METADATOS ---
    const metaH = 38;
    doc.roundedRect(left, y, contentW, metaH, 5).fillAndStroke(BEIGE, BORDER);
    const metaCols = [
      {
        label: 'PEDIDO ORIGEN',
        value: `#${comision.pedido?.numeroPedido ?? comision.pedidoId}`,
      },
      { label: 'FECHA DE EMISIÓN', value: fmtFecha(comision.fechaEmision) },
      {
        label: 'FECHA LIQUIDACIÓN',
        value: comision.fechaLiquidacion ? fmtFecha(comision.fechaLiquidacion) : 'Pendiente',
      },
      {
        label: 'FACTURACIÓN CLIENTE',
        value:
          comision.emisorFacturaCliente === 'COMERCIO'
            ? 'Comercio'
            : 'Plataforma (terceros)',
      },
    ];
    const metaW = contentW / metaCols.length;
    metaCols.forEach((m, i) => {
      const mx = left + i * metaW + 10;
      doc
        .font('Helvetica-Bold')
        .fontSize(6.5)
        .fillColor(MUTED)
        .text(m.label, mx, y + 8, { width: metaW - 14 });
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor(GREEN_DARK)
        .text(m.value, mx, y + 20, { width: metaW - 14 });
    });

    y += metaH + 22;

    // --- TABLA CONTABLE ---
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(GREEN_DARK)
      .text('Conciliación financiera del pedido', left, y);
    y += 16;

    // Encabezado de tabla
    const tableHeaderH = 24;
    doc.rect(left, y, contentW, tableHeaderH).fill(GREEN_ACCENT);

    const colConceptoX = left + 10;
    const colRefX = left + 270;
    const colBaseX = left + 355;
    const colMontoX = left + 425;

    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor('#FFFFFF')
      .text('CONCEPTO', colConceptoX, y + 8)
      .text('REFERENCIA', colRefX, y + 8, { width: 75 })
      .text('TASA', colBaseX, y + 8, { width: 60, align: 'right' })
      .text('MONTO', colMontoX, y + 8, { width: 80, align: 'right' });

    y += tableHeaderH;

    // Fila 1: Venta bruta
    const rowH = 38;
    doc.rect(left, y, contentW, rowH).fillAndStroke('#FFFFFF', BORDER);
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(GREEN_DARK)
      .text('Monto bruto vendido del pedido', colConceptoX, y + 9, { width: 250 });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text('Total cobrado al comprador (subtotal + IVA + envío - descuentos)', colConceptoX, y + 22, {
        width: 250,
      });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(MUTED)
      .text(`#${comision.pedido?.numeroPedido ?? '—'}`, colRefX, y + 14, { width: 75 });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(MUTED)
      .text('100%', colBaseX, y + 14, { width: 60, align: 'right' });
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(GREEN_DARK)
      .text(money(comision.montoBrutoPedido), colMontoX, y + 14, {
        width: 80,
        align: 'right',
      });

    y += rowH;

    // Fila 2: Comisión BigBan
    doc.rect(left, y, contentW, rowH).fillAndStroke(BEIGE, BORDER);
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(GREEN_ACCENT)
      .text('Comisión plataforma BigBan', colConceptoX, y + 9, { width: 250 });
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text('Valor retenido por uso de plataforma según plan vigente', colConceptoX, y + 22, {
        width: 250,
      });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(MUTED)
      .text(comision.numeroFacturaPlataforma, colRefX, y + 14, { width: 75 });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(GREEN_ACCENT)
      .text(`${comision.porcentajeComision}%`, colBaseX, y + 14, {
        width: 60,
        align: 'right',
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(GREEN_ACCENT)
      .text(`-${money(comision.montoComision)}`, colMontoX, y + 14, {
        width: 80,
        align: 'right',
      });

        const montoPenalizaciones = Number(comision.montoPenalizaciones ?? 0);
      if (montoPenalizaciones > 0) {
        y += rowH;
        doc.rect(left, y, contentW, rowH).fillAndStroke('#FEF2F2', BORDER);
        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#991B1B')
          .text('Descuento por penalizaciones', colConceptoX, y + 9, { width: 250 });
        doc
          .font('Helvetica')
          .fontSize(7.5)
          .fillColor(MUTED)
          .text('Multas pendientes aplicadas en esta liquidación', colConceptoX, y + 22, {
            width: 250,
          });
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(MUTED)
          .text('Penalizaciones', colRefX, y + 14, { width: 75 });
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#991B1B')
          .text('—', colBaseX, y + 14, { width: 60, align: 'right' });
        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor('#991B1B')
          .text(`-${money(montoPenalizaciones)}`, colMontoX, y + 14, {
            width: 80,
            align: 'right',
          });
      }
    y += rowH + 18;

    // --- BLOQUE DE TOTALES ALINEADO A LA DERECHA ---
    const totW = 245;
    const totX = right - totW;
    const hasPenalizaciones = montoPenalizaciones > 0;
    const boxH = hasPenalizaciones ? 100 : 82;

    doc.roundedRect(totX, y, totW, boxH, 6).fillAndStroke('#FFFFFF', BORDER);

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(MUTED)
      .text('Venta bruta del pedido', totX + 12, y + 11)
      .font('Helvetica-Bold')
      .fillColor(GREEN_DARK)
      .text(money(comision.montoBrutoPedido), totX + 12, y + 11, {
        width: totW - 24,
        align: 'right',
      });

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor(MUTED)
      .text(`Comisión BigBan (${comision.porcentajeComision}%)`, totX + 12, y + 29)
      .font('Helvetica-Bold')
      .fillColor(GREEN_ACCENT)
      .text(`-${money(comision.montoComision)}`, totX + 12, y + 29, {
        width: totW - 24,
        align: 'right',
      });

      if (hasPenalizaciones) {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor(MUTED)
        .text('Penalizaciones aplicadas', totX + 12, y + 47)
        .font('Helvetica-Bold')
        .fillColor('#991B1B')
        .text(`-${money(montoPenalizaciones)}`, totX + 12, y + 47, {
          width: totW - 24,
          align: 'right',
        });
    }

    // Franja destacada del neto
    const netY = y + (hasPenalizaciones ? 66 : 48);
    doc.roundedRect(totX, netY, totW, 34, 6).fill(GREEN_SOFT);
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor(GREEN_DARK)
      .text('NETO AL COMERCIO', totX + 12, netY + 12);
    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(GREEN_DARK)
      .text(money(comision.montoNetoComercio), totX + 12, netY + 10, {
        width: totW - 24,
        align: 'right',
      });

    // --- PIE DE PÁGINA ---
    const footY = doc.page.height - 72;
    doc
      .moveTo(left, footY)
      .lineTo(right, footY)
      .strokeColor(BORDER)
      .lineWidth(0.8)
      .stroke();

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(
        'Documento interno de conciliación operativa y contable entre BigBan y el comercio afiliado. Sin validez tributaria — el comprobante fiscal electrónico correspondiente se emite por separado ante el SRI.',
        left,
        footY + 9,
        { width: contentW, align: 'center' },
      )
      .text(`Generado el ${fmtFecha(new Date())} · BigBangDelivery`, left, footY + 30, {
        width: contentW,
        align: 'center',
        lineBreak: false,
      });

    doc.end();
  });

  return {
    buffer,
    filename: `comision-${comision.numeroFacturaPlataforma}.pdf`,
  };
}
}