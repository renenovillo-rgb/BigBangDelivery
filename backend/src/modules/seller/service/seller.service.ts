import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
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
import { SuscripcionVendedor } from '../../../entities/suscripcion-vendedor.entity';
import { PlanSuscripcion } from '../../../entities/plan-suscripcion.entity';
import { User } from '../../users/entities/user.entity';
import { ConfigurarTiendaDto } from '../dto/configurar-tienda.dto';

/** Categoría por defecto de los productos sin categoría elegida (no existe en la tabla categorias). */
const CATEGORIA_GENERAL = 'cat-general';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Campos que el administrador revisó al aprobar el producto. Si el vendedor cambia
 * alguno en un producto publicado, el producto vuelve a revisión.
 * El resto (precio, stock, unidad, caducidad, almacenamiento, cupos) se cambia sin revisión.
 */
const CAMPOS_CON_REVISION = [
  'nombre',
  'descripcion',
  'imagenUrl',
  'categoriaId',
  'categoriaNombre',
  'tipo',
  'tarifaIva',
  'duracionServicio',
  'modalidadServicio',
] as const;

/** Estados en los que el producto ya fue aprobado por el administrador. */
const ESTADOS_APROBADOS: EstadoProducto[] = [EstadoProducto.PUBLICADO, EstadoProducto.AGOTADO];

function normalizarCampo(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  return String(valor).trim();
}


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
    @InjectRepository(SuscripcionVendedor)
    private readonly suscripcionRepo: Repository<SuscripcionVendedor>,
    @InjectRepository(PlanSuscripcion)
    private readonly planRepo: Repository<PlanSuscripcion>,
    private readonly dataSource: DataSource,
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

  /**
   * Devuelve la categoría activa elegida para un producto, o null para la categoría general.
   * Rechaza IDs que no existen y categorías que el administrador desactivó.
   */
  private async resolverCategoria(categoriaId?: string): Promise<Categoria | null> {
    if (!categoriaId || categoriaId === CATEGORIA_GENERAL) return null;
    const categoria = UUID_RE.test(categoriaId)
      ? await this.categoriaRepo.findOne({ where: { id: categoriaId } })
      : null;
    if (!categoria) {
      throw new BadRequestException('La categoría seleccionada no existe.');
    }
    if (!categoria.activa) {
      throw new BadRequestException(
        'La categoría seleccionada está desactivada. Elige otra categoría.',
      );
    }
    return categoria;
  }

  /**
   * Método interno de seguridad: obtiene el perfil comercial asociado al usuario autenticado
   */
  private async getVendedorAutenticado(usuarioId: string): Promise<PerfilVendedorEntity> {
    const perfil = await this.perfilRepo.findOne({ where: { usuarioId } });
    if (!perfil) {
      throw new NotFoundException(
        'Primero configura tu tienda: completa los datos de tu negocio en el panel del vendedor.',
      );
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
  // 1.b CONFIGURACIÓN INICIAL DE LA TIENDA
  // ==========================================

  /**
   * Estado de la cuenta del vendedor. Sin perfil ni tienda, el panel le pide configurar
   * su tienda; con tienda pendiente o suspendida, le explica por qué no vende todavía.
   */
  async cambiarApertura(usuarioId: string, abierta: boolean) {
    const tienda = await this.tiendaRepo.findOne({ where: { vendedorId: usuarioId } });
    if (!tienda) {
      throw new NotFoundException('Primero configura tu tienda.');
    }
    // update en vez de save: solo cambia esta columna, sin pisar lo que el admin haya cambiado.
    await this.tiendaRepo.update(tienda.id, { abierta });
    return { abierta };
  }

  async getMiTienda(usuarioId: string) {
    const [perfil, tienda] = await Promise.all([
      this.perfilRepo.findOne({ where: { usuarioId } }),
      this.tiendaRepo.findOne({ where: { vendedorId: usuarioId } }),
    ]);

    let suscripcion: SuscripcionVendedor | null = null;
    let plan: PlanSuscripcion | null = null;

    if (tienda) {
      suscripcion =
        (await this.suscripcionRepo.findOne({
          where: { tiendaId: tienda.id, estado: 'activa' },
          order: { fechaFin: 'DESC' },
        })) ??
        (await this.suscripcionRepo.findOne({
          where: { tiendaId: tienda.id },
          order: { fechaFin: 'DESC' },
        }));

      if (suscripcion && UUID_RE.test(suscripcion.planId)) {
        plan = await this.planRepo.findOne({ where: { id: suscripcion.planId } });
      }
    }

    if (!plan) {
      plan =
        (await this.planRepo.findOne({ where: { nombre: 'Básico', activo: true } })) ??
        (await this.planRepo.findOne({ where: { activo: true }, order: { precioMensual: 'ASC' } }));
    }

    return {
      configurada: Boolean(perfil && tienda),
      perfil,
      tienda,
      suscripcion,
      plan,
    };
  }

  /**
   * Crea el perfil fiscal y la tienda (pendiente de aprobación) en una sola transacción.
   * Solo se puede hacer una vez: los cambios posteriores van por solicitud al administrador.
   */
  async configurarTienda(usuarioId: string, dto: ConfigurarTiendaDto) {
    return this.dataSource.transaction(async (manager) => {
      const usuario = await manager.findOne(User, { where: { id: usuarioId } });
      if (!usuario || usuario.rol !== 'vendedor') {
        throw new ForbiddenException('Solo una cuenta de vendedor puede configurar una tienda.');
      }

      const [perfilExistente, tiendaExistente] = await Promise.all([
        manager.exists(PerfilVendedorEntity, { where: { usuarioId } }),
        manager.exists(Tienda, { where: { vendedorId: usuarioId } }),
      ]);
      if (perfilExistente || tiendaExistente) {
        throw new ConflictException(
          'Tu tienda ya está configurada. Para cambiar datos fiscales, envía una solicitud desde "Mi perfil".',
        );
      }

      const identificacionEnUso = await manager.exists(PerfilVendedorEntity, {
        where: { identificacionFiscal: dto.identificacionFiscal },
      });
      if (identificacionEnUso) {
        throw new ConflictException('Ese RUC o cédula ya está registrado por otro vendedor.');
      }

      const categoria = await manager.findOne(Categoria, {
        where: { id: dto.categoriaPrincipalId },
      });
      if (!categoria || !categoria.activa) {
        throw new BadRequestException('La categoría principal elegida no existe o está desactivada.');
      }

      const telefono = dto.telefono ?? usuario.telefono;
      const email = dto.emailContacto ?? usuario.email;

      const perfil = await manager.save(
        manager.create(PerfilVendedorEntity, {
          usuarioId,
          nombreCompleto: `${usuario.nombres} ${usuario.apellidos}`.trim(),
          nombreComercial: dto.nombreComercial,
          identificacionFiscal: dto.identificacionFiscal,
          email,
          telefono,
          direccionNegocio: dto.direccionNegocio,
          ...(dto.obligadoContabilidad !== undefined
            ? { obligadoContabilidad: dto.obligadoContabilidad }
            : {}),
          ...(dto.contribuyenteRimpe !== undefined
            ? { contribuyenteRimpe: dto.contribuyenteRimpe }
            : {}),
        }),
      );

      const tienda = await manager.save(
        manager.create(Tienda, {
          vendedorId: usuarioId,
          nombreComercial: dto.nombreComercial,
          ruc: dto.identificacionFiscal,
          categoriaPrincipal: categoria.nombre,
          descripcion: dto.descripcion,
          direccion: dto.direccionNegocio,
          telefono,
          emailComercial: email,
          horarioAtencion: dto.horarioAtencion,
          estado: 'pendiente',
        }),
      );

      const plan =
        (await manager.findOne(PlanSuscripcion, { where: { nombre: 'Básico', activo: true } })) ??
        (await manager.findOne(PlanSuscripcion, {
          where: { activo: true },
          order: { precioMensual: 'ASC' },
        }));

      return { configurada: true, perfil, tienda, suscripcion: null, plan };
    });
  }

  // ==========================================
  // 2. CATÁLOGO DE PRODUCTOS Y SERVICIOS
  // ==========================================

  async getProductos(usuarioId: string, tipo?: TipoItem, estado?: EstadoProducto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);

    // Los productos eliminados (DESACTIVADO) solo se listan si se piden explícitamente.
    const where: any = { vendedorId: perfil.id, estado: estado ?? Not(EstadoProducto.DESACTIVADO) };
    if (tipo) where.tipo = tipo;

    return this.productoRepo.find({
      where,
      order: { fechaCreacion: 'DESC' },
    });
  }

  async createProducto(usuarioId: string, dto: CreateProductDto) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    await this.validarTiendaNoSuspendida(usuarioId);
    const categoria = await this.resolverCategoria(dto.categoriaId);

    if (dto.tipo === TipoItem.PERECIBLE) {
      this.validarFechaCaducidadVigente(dto.fechaCaducidad);
    }

    const { borrador, ...campos } = dto;
    if (categoria) {
      // El nombre se toma de la base, nunca del cliente.
      campos.categoriaId = categoria.id;
      campos.categoriaNombre = categoria.nombre;
    }
    const nuevoProducto = this.productoRepo.create({
      ...campos,
      tarifaIva: campos.tarifaIva ?? 15,
      vendedorId: perfil.id,
      estado: borrador ? EstadoProducto.BORRADOR : EstadoProducto.PENDIENTE_REVISION,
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
      const categoria = await this.resolverCategoria(dto.categoriaId);
      dto = {
        ...dto,
        categoriaId: categoria?.id ?? CATEGORIA_GENERAL,
        categoriaNombre: categoria?.nombre ?? dto.categoriaNombre,
      };
    }

    const tipoFinal = dto.tipo ?? producto.tipo;
    const fechaCaducidadFinal = dto.fechaCaducidad ?? producto.fechaCaducidad;

    if (tipoFinal === TipoItem.PERECIBLE) {
      this.validarFechaCaducidadVigente(fechaCaducidadFinal);
    }

    const { borrador, ...campos } = dto;
    const camposConRevision = this.camposConRevisionModificados(producto, campos);
    Object.assign(producto, campos);
    producto.estado = this.estadoTrasEditar(producto, borrador, camposConRevision);
    if (producto.estado === EstadoProducto.PENDIENTE_REVISION) {
      producto.motivoRechazo = null as any;
      producto.pausado = false;
    }
    return this.productoRepo.save(producto);
  }

  /** Campos con revisión cuyo valor realmente cambia (el frontend envía todos en cada edición). */
  private camposConRevisionModificados(
    producto: ProductoEntity,
    cambios: Omit<UpdateProductDto, 'borrador'>,
  ): string[] {
    return CAMPOS_CON_REVISION.filter(
      (campo) =>
        cambios[campo] !== undefined &&
        normalizarCampo(cambios[campo]) !== normalizarCampo(producto[campo]),
    );
  }

  /**
   * Estado del producto después de que el vendedor lo edita:
   * - borrador o rechazado: vuelve a revisión, salvo que lo guarde como borrador;
   * - en revisión: sigue en revisión (o vuelve a borrador si el vendedor lo retira);
   * - publicado: sigue publicado si solo cambió precio, stock u otros datos menores;
   *   si cambió algo que el administrador revisó, vuelve a revisión.
   */
  private estadoTrasEditar(
    producto: ProductoEntity,
    borrador: boolean | undefined,
    camposConRevision: string[],
  ): EstadoProducto {
    switch (producto.estado) {
      case EstadoProducto.BORRADOR:
      case EstadoProducto.RECHAZADO:
      case EstadoProducto.PENDIENTE_REVISION:
        return borrador ? EstadoProducto.BORRADOR : EstadoProducto.PENDIENTE_REVISION;
      case EstadoProducto.PUBLICADO:
      case EstadoProducto.AGOTADO:
        if (borrador) {
          throw new BadRequestException(
            'Un producto publicado no puede volver a borrador. Si quieres ocultarlo, usa "Pausar".',
          );
        }
        return camposConRevision.length > 0 ? EstadoProducto.PENDIENTE_REVISION : producto.estado;
      default:
        throw new BadRequestException('Este producto fue eliminado y ya no se puede editar.');
    }
  }

  /**
   * Pausa o reanuda un producto aprobado. No pasa por revisión: el administrador ya lo aprobó.
   */
  async pausarProducto(usuarioId: string, productoId: string, pausado: boolean) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    const producto = await this.productoRepo.findOne({ where: { id: productoId } });

    if (!producto) {
      throw new NotFoundException('El producto o servicio no existe.');
    }
    if (producto.vendedorId !== perfil.id) {
      throw new ForbiddenException('No tienes permisos para modificar este producto.');
    }
    if (!ESTADOS_APROBADOS.includes(producto.estado)) {
      throw new BadRequestException(
        'Solo se pueden pausar o reanudar productos ya aprobados por la administración.',
      );
    }
    if (!pausado) {
      await this.validarTiendaNoSuspendida(usuarioId);
      if (producto.tipo === TipoItem.PERECIBLE) {
        this.validarFechaCaducidadVigente(producto.fechaCaducidad);
      }
    }

    producto.pausado = pausado;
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