import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PerfilVendedorEntity } from '../entities/perfil-vendedor.entity';
import { EstadoProducto, ProductoEntity, TipoItem } from '../entities/product.entity';
import { EstadoSolicitud, SolicitudPerfilEntity } from '../entities/solicitud-perfil.entity';
import { EstadoHistoria, SolicitudHistoriaEntity } from '../entities/solicitud-historia.entity';
import { CreateProfileRequestDto } from '../dto/create-profile-request.dto';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import { CreateStoryRequestDto } from '../dto/create-story-request.dto';
import { Tienda } from '../../../entities/tienda.entity';
import { Categoria } from '../../../entities/categoria.entity';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


@Injectable()
export class SellerService {
  constructor(
    @InjectRepository(PerfilVendedorEntity)
    private readonly perfilRepo: Repository<PerfilVendedorEntity>,
    @InjectRepository(ProductoEntity)
    private readonly productoRepo: Repository<ProductoEntity>,
    @InjectRepository(SolicitudPerfilEntity)
    private readonly solicitudPerfilRepo: Repository<SolicitudPerfilEntity>,
    @InjectRepository(SolicitudHistoriaEntity)
    private readonly solicitudHistoriaRepo: Repository<SolicitudHistoriaEntity>,
    @InjectRepository(Tienda)
    private readonly tiendaRepo: Repository<Tienda>,
    @InjectRepository(Categoria)
    private readonly categoriaRepo: Repository<Categoria>,
  ) {}

  /**
   * Sanción del administrador: con la tienda suspendida el vendedor no puede crear ni
   * editar productos (sí verlos y desactivarlos). Sus productos tampoco se muestran en
   * el catálogo mientras dure la suspensión (ver aplicarFiltroCatalogoPublico).
   */
  private async validarTiendaNoSuspendida(usuarioId: string) {
    const suspendida = await this.tiendaRepo.exists({
      where: { vendedorId: usuarioId, estado: 'suspendido' },
    });
    if (suspendida) {
      throw new ForbiddenException(
        'Tu tienda está suspendida por la administración. No puedes crear ni editar productos hasta que sea reactivada.',
      );
    }
  }

  /** No se pueden asignar productos a una categoría que el administrador desactivó. */
  private async validarCategoriaActiva(categoriaId?: string) {
    // Las categorías por defecto ('cat-general') no son registros de la tabla categorias.
    if (!categoriaId || !UUID_RE.test(categoriaId)) return;
    const inactiva = await this.categoriaRepo.exists({
      where: { id: categoriaId, activa: false },
    });
    if (inactiva) {
      throw new BadRequestException(
        'La categoría seleccionada está desactivada. Elige otra categoría.',
      );
    }
  }

  /**
   * Método interno de seguridad: obtiene el perfil comercial asociado al usuario autenticado
   */
  private async getVendedorAutenticado(usuarioId: string): Promise<PerfilVendedorEntity> {
    const perfil = await this.perfilRepo.findOne({ where: { usuarioId } });
    if (!perfil) {
      throw new NotFoundException('No se encontró un perfil de vendedor asociado a este usuario.');
    }
    return perfil;
  }

  private validarFechaCaducidadVigente(fechaCaducidad?: string) {
    if (!fechaCaducidad) return;

    const hoyEcuador = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Guayaquil',
    }).format(new Date()); // Formato YYYY-MM-DD

    if (fechaCaducidad < hoyEcuador) {
      throw new BadRequestException(
        'No se puede registrar ni mantener activo un producto perecible con fecha de caducidad vencida.',
      );
    }
  }

  // ==========================================
  // 1. GESTIÓN DE PERFIL Y SOLICITUDES
  // ==========================================

  async getPerfil(usuarioId: string) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    const solicitudes = await this.solicitudPerfilRepo.find({
      where: { vendedorId: perfil.id },
      order: { fechaCreacion: 'DESC' },
    });
    return { perfil, solicitudes };
  }

  async crearSolicitudCambioPerfil(usuarioId: string, dto: CreateProfileRequestDto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);

    // Obtenemos el valor actual real desde la BD, nunca desde el cliente
    const valorActual = String(perfil[dto.campoAModificar] ?? '');

    if (valorActual === dto.nuevoValor.trim()) {
      throw new BadRequestException('El nuevo valor debe ser diferente al valor registrado actualmente.');
    }

    const solicitud = this.solicitudPerfilRepo.create({
      vendedorId: perfil.id,
      campoAModificar: dto.campoAModificar,
      valorActual,
      nuevoValor: dto.nuevoValor.trim(),
      justificacion: dto.justificacion.trim(),
      estado: EstadoSolicitud.PENDIENTE,
    });

    return this.solicitudPerfilRepo.save(solicitud);
  }

  // ==========================================
  // 2. CATÁLOGO DE PRODUCTOS Y SERVICIOS
  // ==========================================

  async getProductos(usuarioId: string, tipo?: TipoItem, estado?: EstadoProducto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);

    const where: any = { vendedorId: perfil.id };
    if (tipo) where.tipo = tipo;
    if (estado) where.estado = estado;

    return this.productoRepo.find({
      where,
      order: { fechaCreacion: 'DESC' },
    });
  }

  async createProducto(usuarioId: string, dto: CreateProductDto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    await this.validarTiendaNoSuspendida(usuarioId);
    await this.validarCategoriaActiva(dto.categoriaId);

    if (dto.tipo === TipoItem.PERECIBLE) {
      this.validarFechaCaducidadVigente(dto.fechaCaducidad);
    }

    const nuevoProducto = this.productoRepo.create({
      ...dto,
      tarifaIva: dto.tarifaIva ?? 15,
      vendedorId: perfil.id,
      estado: EstadoProducto.PENDIENTE_REVISION,
    });

    return this.productoRepo.save(nuevoProducto);
  }

  async updateProducto(usuarioId: string, productoId: string, dto: UpdateProductDto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    const producto = await this.productoRepo.findOne({ where: { id: productoId } });

    if (!producto) {
      throw new NotFoundException('El producto o servicio no existe.');
    }

    if (producto.vendedorId !== perfil.id) {
      throw new ForbiddenException('No tienes permisos para modificar este producto.');
    }

    await this.validarTiendaNoSuspendida(usuarioId);
    if (dto.categoriaId !== undefined && dto.categoriaId !== producto.categoriaId) {
      await this.validarCategoriaActiva(dto.categoriaId);
    }

    const tipoFinal = dto.tipo ?? producto.tipo;
    const fechaCaducidadFinal = dto.fechaCaducidad ?? producto.fechaCaducidad;

    if (tipoFinal === TipoItem.PERECIBLE) {
      this.validarFechaCaducidadVigente(fechaCaducidadFinal);
    }

    // Si estaba rechazado y el vendedor lo corrige, vuelve a revisión sin despublicar los que ya estaban PUBLICADOS por cambios menores de precio/stock
    if (producto.estado === EstadoProducto.RECHAZADO) {
      producto.estado = EstadoProducto.PENDIENTE_REVISION;
      producto.motivoRechazo = null as any;
    }

    Object.assign(producto, dto);
    return this.productoRepo.save(producto);
  }

  async deleteProducto(usuarioId: string, productoId: string) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    const producto = await this.productoRepo.findOne({ where: { id: productoId } });

    if (!producto) {
      throw new NotFoundException('El producto o servicio no existe.');
    }

    if (producto.vendedorId !== perfil.id) {
      throw new ForbiddenException('No tienes permisos para eliminar este producto.');
    }

    // Desactivación lógica para no romper historiales de pedidos o facturas pasadas
    producto.estado = EstadoProducto.DESACTIVADO;
    return this.productoRepo.save(producto);
  }

  // ==========================================
  // 3. HISTORIAS DE PRODUCTO (STORYTELLING)
  // ==========================================

  async getHistorias(usuarioId: string) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    return this.solicitudHistoriaRepo.find({
      where: { vendedorId: perfil.id },
      relations: {
        producto: true,
        },
      order: { fechaCreacion: 'DESC' },
    });
  }

  async createHistoria(usuarioId: string, dto: CreateStoryRequestDto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    const producto = await this.productoRepo.findOne({ where: { id: dto.productoId } });

    if (!producto) {
      throw new NotFoundException('El producto seleccionado no existe.');
    }

    if (producto.vendedorId !== perfil.id) {
      throw new ForbiddenException('Solo puedes postular historias para tus propios productos.');
    }

    const codigoAleatorio = `HIST-${Math.floor(1000 + Math.random() * 9000)}`;

    const nuevaHistoria = this.solicitudHistoriaRepo.create({
      codigoHistoria: codigoAleatorio,
      productoId: producto.id,
      vendedorId: perfil.id,
      historiaPropuesta: dto.historiaPropuesta.trim(),
      mediaUrl: dto.mediaUrl,
      estado: EstadoHistoria.EN_REVISION,
    });

    return this.solicitudHistoriaRepo.save(nuevaHistoria);
  }

  async updateHistoria(
    usuarioId: string,
    historiaId: string,
    dto: { historiaPropuesta?: string; mediaUrl?: string },
  ) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    const historia = await this.solicitudHistoriaRepo.findOne({ where: { id: historiaId } });

    if (!historia) {
      throw new NotFoundException('La historia solicitada no existe.');
    }

    if (historia.vendedorId !== perfil.id) {
      throw new ForbiddenException('No tienes permisos para editar esta historia.');
    }

    if (historia.estado !== EstadoHistoria.RECHAZADA && historia.estado !== EstadoHistoria.EN_REVISION) {
      throw new BadRequestException(
        'Solo se pueden corregir historias que estén en revisión o hayan sido rechazadas.',
      );
    }

    if (dto.historiaPropuesta) {
      historia.historiaPropuesta = dto.historiaPropuesta.trim();
    }
    if (dto.mediaUrl !== undefined) {
      historia.mediaUrl = dto.mediaUrl;
    }

    historia.estado = EstadoHistoria.EN_REVISION;
    return this.solicitudHistoriaRepo.save(historia);
  }
}