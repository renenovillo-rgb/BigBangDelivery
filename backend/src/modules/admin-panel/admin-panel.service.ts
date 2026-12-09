import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository, type FindOptionsSelect } from 'typeorm';
import { Tienda, type EstadoTienda } from '../../entities/tienda.entity';
import { HistoriaProducto, type EstadoHistoria } from '../../entities/historia-producto.entity';
import { Categoria } from '../../entities/categoria.entity';
import { Pedido } from '../../entities/pedido.entity';
import { SuscripcionVendedor } from '../../entities/suscripcion-vendedor.entity';
import { User, type EstadoUsuario } from '../users/entities/user.entity';
import { DetallePedido } from '../../entities/detalle-pedido.entity';
import { ProductoEntity, EstadoProducto } from '../seller/entities/product.entity';

const LIMITE_POR_DEFECTO = 100;
const LIMITE_MAXIMO = 500;
const OBSERVACIONES_MAX = 2000;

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
    @InjectRepository(User) private userRepo: Repository<User>,
    private dataSource: DataSource,
  ) {}

  // ───────────────────────── Utilidades ─────────────────────────

  private paginacion(page: number, limit: number): { skip: number; take: number } {
    const p = Number.isSafeInteger(page) && page >= 1 ? page : 1;
    const l =
      Number.isSafeInteger(limit) && limit >= 1 ? Math.min(limit, LIMITE_MAXIMO) : LIMITE_POR_DEFECTO;
    return { skip: (p - 1) * l, take: l };
  }

  /** Auditoría provisional por log estructurado (solo IDs, sin PII). Reemplazar por tabla audit_log. */
  private auditar(accion: string, adminId: string, detalle: Record<string, unknown>): void {
    this.logger.log(
      JSON.stringify({
        evento: 'ADMIN_AUDIT',
        accion,
        adminId,
        ...detalle,
        fecha: new Date().toISOString(),
      }),
    );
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

  /**
   * Reactiva un producto agotado cuando vuelve a tener stock disponible.
   */
  private estadoTrasReponer(estadoActual: EstadoProducto, stock: number): EstadoProducto | null {
    if (stock <= 0) return null;
    if (estadoActual !== EstadoProducto.AGOTADO) return null;
    return EstadoProducto.PUBLICADO;
  }

  // ───────────────────────── Dashboard ─────────────────────────

  async getDashboardStats() {
    const [totalUsuarios, tiendasPendientes, historiasPendientes, totalPedidos] = await Promise.all([
      this.userRepo.count(),
      this.tiendaRepo.count({ where: { estado: 'pendiente' } }),
      this.historiaRepo.count({ where: { estado: 'EN_REVISION' } }),
      this.pedidoRepo.count(),
    ]);
    return { totalUsuarios, tiendasPendientes, historiasPendientes, totalPedidos };
  }

  // ───────────────────────── Tiendas ─────────────────────────

  async getTiendas(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.tiendasConVendedor().orderBy('t.id', 'ASC').skip(skip).take(take).getMany();
  }

  async updateEstadoTienda(id: string, estado: EstadoTienda, adminId: string) {
    const res = await this.tiendaRepo.update(id, { estado });
    if (!res.affected) {
      throw new NotFoundException(`Tienda con ID ${id} no encontrada`);
    }
    this.auditar('TIENDA_ESTADO', adminId, { tiendaId: id, estado });
    return this.obtenerTiendaConVendedor(id);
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
    this.auditar('HISTORIA_MODERADA', adminId, { historiaId: id, estado });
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
      this.auditar('CATEGORIA_CREADA', adminId, { categoriaId: guardada.id });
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

    try {
      const res = await this.categoriaRepo.update(id, cambios);
      if (!res.affected) {
        throw new NotFoundException(`Categoría con ID ${id} no encontrada`);
      }
    } catch (error) {
      if (this.esViolacionUnica(error)) {
        throw new ConflictException('Ya existe una categoría con ese nombre');
      }
      throw error;
    }
    this.auditar('CATEGORIA_ACTUALIZADA', adminId, { categoriaId: id, campos: Object.keys(cambios) });
    return this.categoriaRepo.findOne({ where: { id } });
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
      return manager.findOne(User, { where: { id }, select: USUARIO_PUBLICO });
    });

    this.auditar('USUARIO_ESTADO', adminActualId, { usuarioId: id, estado });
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
      pedido.estadoPedido = 'CANCELADO';
      await manager.save(pedido);

      const detalles = await manager.find(DetallePedido, { where: { pedidoId: id } });

      // Se agregan cantidades por producto (líneas repetidas) y se bloquea en orden estable de id.
      const cantidades = new Map<string, number>();
      for (const detalle of detalles) {
        if (detalle.productoId && detalle.cantidad > 0) {
          cantidades.set(detalle.productoId, (cantidades.get(detalle.productoId) ?? 0) + detalle.cantidad);
        }
      }

      let productosRepuestos = 0;
      if (cantidades.size > 0) {
        const productos = await manager.find(ProductoEntity, {
          where: { id: In(Array.from(cantidades.keys())) },
          lock: { mode: 'pessimistic_write' },
          order: { id: 'ASC' },
        });

        for (const producto of productos) {
          if (producto.stock === null || producto.stock === undefined) continue; // stock ilimitado
          producto.stock += cantidades.get(producto.id) ?? 0;
          const nuevoEstado = this.estadoTrasReponer(producto.estado, producto.stock);
          if (nuevoEstado) producto.estado = nuevoEstado;
          productosRepuestos++;
        }
        await manager.save(productos);
      }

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

    this.auditar('PEDIDO_CANCELADO', adminId, {
      pedidoId: id,
      requiereReembolso: resultado.requiereReembolso,
      productosRepuestos: resultado.productosRepuestos,
    });
    return {
      message: resultado.message,
      requiereReembolso: resultado.requiereReembolso,
      pedido: resultado.pedido,
    };
  }

  // ───────────────────────── Suscripciones ─────────────────────────

  async getSuscripciones(page = 1, limit = LIMITE_POR_DEFECTO) {
    const { skip, take } = this.paginacion(page, limit);
    return this.suscripcionRepo.find({ relations: { tienda: true }, order: { id: 'ASC' }, skip, take });
  }
}