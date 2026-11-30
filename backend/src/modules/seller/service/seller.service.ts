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
  ) {}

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

    const nuevoProducto = this.productoRepo.create({
      ...dto,
      vendedorId: perfil.id,
      // Regla de negocio: todo ítem nuevo pasa primero por moderación del Admin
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

    // Aislamiento de datos: verifica que el producto pertenezca a esta tienda
    if (producto.vendedorId !== perfil.id) {
      throw new ForbiddenException('No tienes permisos para modificar este producto.');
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
}