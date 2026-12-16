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
import { HistoriaProducto, type EstadoHistoria } from '../../entities/historia-producto.entity';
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

@Injectable()
export class AdminPanelService {
  private readonly logger = new Logger(AdminPanelService.name);

  constructor(
    @InjectRepository(Tienda) private tiendaRepo: Repository<Tienda>,
    @InjectRepository(HistoriaProducto) private historiaRepo: Repository<HistoriaProducto>,
    @InjectRepository(Categoria) private categoriaRepo: Repository<Categoria>,
    @InjectRepository(Pedido) private pedidoRepo: Repository<Pedido>,
    @InjectRepository(SuscripcionVendedor) private suscripcionRepo: Repository<SuscripcionVendedor>,
    @InjectRepository(PlanSuscripcion) private planRepo: Repository<PlanSuscripcion>,
    @InjectRepository(LiquidacionComision)
    private comisionRepo: Repository<LiquidacionComision>,
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(AuditoriaAdmin) private auditoriaRepo: Repository<AuditoriaAdmin>,
    @InjectRepository(ProductoEntity) private productoRepo: Repository<ProductoEntity>,
    private dataSource: DataSource,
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


  // ───────────────────────── Dashboard ─────────────────────────

  async getDashboardStats() {
    const [totalUsuarios, tiendasPendientes, historiasPendientes, totalPedidos, productosPendientes] =
      await Promise.all([
        this.userRepo.count(),
        this.tiendaRepo.count({ where: { estado: 'pendiente' } }),
        this.historiaRepo.count({ where: { estado: 'EN_REVISION' } }),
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
    return this.historiaRepo.find({ order: { fechaCreacion: 'DESC' }, skip, take });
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
    if (estado === 'RECHAZADA' && !observaciones) {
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

      // No se marca 'reembolsado' sin reembolso real en la pasarela: se informa que está pendiente.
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
          detalle: { requiereReembolso, productosRepuestos },
        },
        manager,
      );

      return {
        message: 'Pedido cancelado y stock devuelto exitosamente',
        requiereReembolso,
        productosRepuestos,
        pedido: {
          id: pedido.id,
          numeroPedido: pedido.numeroPedido,
          estadoPedido: pedido.estadoPedido,
          estadoPago: pedido.estadoPago,
          total: pedido.total,
        },
      };
    });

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
      montoNetoComercio: item.montoNetoComercio,
      emisorFacturaCliente: item.emisorFacturaCliente,
      estadoLiquidacion: item.estadoLiquidacion,
      fechaEmision: item.fechaEmision,
      fechaLiquidacion: item.fechaLiquidacion,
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

    const [items, rawTotals] = await Promise.all([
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
    ]);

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
      items: items.map((item) => this.formatearComision(item)),
    };
  }

  async liquidarComision(id: string, adminId: string) {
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
}