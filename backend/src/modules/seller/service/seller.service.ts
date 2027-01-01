import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import { PerfilVendedorEntity } from '../entities/perfil-vendedor.entity';
import { EstadoProducto, ModalidadServicio, ProductoEntity, TipoItem } from '../entities/product.entity';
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
import * as ExcelJS from 'exceljs';
import { LiquidacionComision } from '../../../entities/liquidacion-comision.entity';
import { PenalizacionVendedor } from '../../../entities/penalizacion-vendedor.entity';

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

/** Fila con observaciones en una carga masiva (Excel o CSV). */
export interface ErrorImportacion {
  hoja: string;
  fila: number;
  nombre: string;
  errores: string[];
}

interface ContextoImportacion {
  catPorId: Map<string, Categoria>;
  catPorNombre: Map<string, Categoria>;
  hoyEcuador: string;
}

/**
 * Lee un CSV (RFC 4180): campos entre comillas con comas, saltos de línea y comillas
 * dobles escapadas (""). El separador se detecta en la primera línea: punto y coma
 * si aparece más que la coma (así exporta Excel con configuración regional en español).
 */
export function parsearCsv(texto: string): string[][] {
  const primeraLinea = texto.split(/\r?\n/, 1)[0] ?? '';
  const cuenta = (c: string) => primeraLinea.split(c).length - 1;
  const sep = cuenta(';') > cuenta(',') ? ';' : ',';

  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let enComillas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') {
        enComillas = false;
      } else {
        campo += c;
      }
    } else if (c === '"') {
      enComillas = true;
    } else if (c === sep) {
      fila.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = '';
    } else {
      campo += c;
    }
  }
  if (campo !== '' || fila.length > 0) {
    fila.push(campo);
    filas.push(fila);
  }
  return filas;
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

    @InjectRepository(LiquidacionComision)
    private readonly comisionRepo: Repository<LiquidacionComision>,

    @InjectRepository(PenalizacionVendedor) private penalizacionRepo: Repository<PenalizacionVendedor>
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

  // Si no se guarda como borrador, validar el límite de productos del plan activo
  if (!borrador) {
    await this.validarLimiteProductos(usuarioId, perfil.id);
  }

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

private async validarLimiteProductos(usuarioId: string, perfilId: string) {
  const tienda = await this.tiendaRepo.findOne({ where: { vendedorId: usuarioId } });
  if (!tienda) return;

  const suscripcion = await this.suscripcionRepo.findOne({
    where: { tiendaId: tienda.id, estado: 'activa' },
    order: { fechaFin: 'DESC' },
  });
  if (!suscripcion) return;

  const plan = await this.planRepo.findOne({ where: { id: suscripcion.planId } });
  if (!plan || plan.limiteProductos == null || plan.limiteProductos <= 0) return;

  const actuales = await this.productoRepo.count({
    where: {
      vendedorId: perfilId,
      estado: In([
        EstadoProducto.PENDIENTE_REVISION,
        EstadoProducto.PUBLICADO,
        EstadoProducto.AGOTADO,
      ]),
    },
  });

  if (actuales >= plan.limiteProductos) {
    throw new ForbiddenException(
      `Has alcanzado el límite de ${plan.limiteProductos} productos de tu plan ${plan.nombre}.`,
    );
  }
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
  // 2.b CARGA MASIVA DE PRODUCTOS DESDE EXCEL
  // ==========================================

  private extraerTextoCelda(valor: ExcelJS.CellValue): string {
    if (valor === null || valor === undefined) return '';
    if (valor instanceof Date) {
      return new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Guayaquil',
      }).format(valor); // YYYY-MM-DD
    }
    if (typeof valor === 'object') {
      if ('text' in valor && valor.text) return String(valor.text).trim();
      if ('result' in valor && valor.result !== undefined) return String(valor.result).trim();
      if ('richText' in valor && Array.isArray(valor.richText)) {
        return valor.richText.map((r: { text: string }) => r.text).join('').trim();
      }
    }
    return String(valor).trim();
  }

  private parsearNumero(texto: string): number {
    if (!texto) return NaN;
    // Soporta "12.50" o "12,50"
    const normalizado = texto.replace(',', '.');
    return Number(normalizado);
  }

  async generarPlantillaProductosExcel(): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();

    const aplicarEstiloHeader = (hoja: ExcelJS.Worksheet) => {
      const headerRow = hoja.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1F6F43' },
      };
    };

    // 1. Hoja Perecibles
    const hojaPerecibles = workbook.addWorksheet('Perecibles');
    hojaPerecibles.columns = [
      { header: 'nombre', key: 'nombre', width: 28 },
      { header: 'descripcion', key: 'descripcion', width: 38 },
      { header: 'precio', key: 'precio', width: 12 },
      { header: 'tarifa_iva', key: 'tarifa_iva', width: 12 },
      { header: 'categoria', key: 'categoria', width: 22 },
      { header: 'stock', key: 'stock', width: 10 },
      { header: 'unidad_medida', key: 'unidad_medida', width: 16 },
      { header: 'fecha_caducidad', key: 'fecha_caducidad', width: 18 },
      { header: 'condiciones_almacenamiento', key: 'condiciones_almacenamiento', width: 30 },
      { header: 'imagen_url', key: 'imagen_url', width: 30 },
    ];
    aplicarEstiloHeader(hojaPerecibles);
    hojaPerecibles.addRow({
      nombre: 'Yogurt artesanal de mora',
      descripcion: 'Yogurt natural endulzado con panela, presentación 500 ml.',
      precio: 3.5,
      tarifa_iva: 0,
      categoria: '',
      stock: 20,
      unidad_medida: 'botella',
      fecha_caducidad: '2027-01-30',
      condiciones_almacenamiento: 'Mantener refrigerado entre 2°C y 6°C',
      imagen_url: '',
      borrador: 'SI',
    });

    // 2. Hoja No_Perecibles
    const hojaNoPerecibles = workbook.addWorksheet('No_Perecibles');
    hojaNoPerecibles.columns = [
      { header: 'nombre', key: 'nombre', width: 28 },
      { header: 'descripcion', key: 'descripcion', width: 38 },
      { header: 'precio', key: 'precio', width: 12 },
      { header: 'tarifa_iva', key: 'tarifa_iva', width: 12 },
      { header: 'categoria', key: 'categoria', width: 22 },
      { header: 'stock', key: 'stock', width: 10 },
      { header: 'unidad_medida', key: 'unidad_medida', width: 16 },
      { header: 'imagen_url', key: 'imagen_url', width: 30 },
    ];
    aplicarEstiloHeader(hojaNoPerecibles);
    hojaNoPerecibles.addRow({
      nombre: 'Café molido orgánico 500g',
      descripcion: 'Tueste medio de altura, cultivado en Loja.',
      precio: 8.5,
      tarifa_iva: 15,
      categoria: '',
      stock: 35,
      unidad_medida: 'funda',
      imagen_url: '',
      borrador: 'SI',
    });

    // 3. Hoja Servicios
    const hojaServicios = workbook.addWorksheet('Servicios');
    hojaServicios.columns = [
      { header: 'nombre', key: 'nombre', width: 28 },
      { header: 'descripcion', key: 'descripcion', width: 38 },
      { header: 'precio', key: 'precio', width: 12 },
      { header: 'tarifa_iva', key: 'tarifa_iva', width: 12 },
      { header: 'categoria', key: 'categoria', width: 22 },
      { header: 'duracion_servicio', key: 'duracion_servicio', width: 18 },
      { header: 'modalidad_servicio', key: 'modalidad_servicio', width: 20 },
      { header: 'cupos_diarios', key: 'cupos_diarios', width: 14 },
      { header: 'imagen_url', key: 'imagen_url', width: 30 },
    ];
    aplicarEstiloHeader(hojaServicios);
    hojaServicios.addRow({
      nombre: 'Mantenimiento preventivo laptop',
      descripcion: 'Limpieza interna, cambio de pasta térmica y revisión.',
      precio: 25,
      tarifa_iva: 15,
      categoria: '',
      duracion_servicio: '2 horas',
      modalidad_servicio: ModalidadServicio.PRESENCIAL,
      cupos_diarios: 4,
      imagen_url: '',
      borrador: 'SI',
    });

    // 4. Hoja Categorias_Validas
    const categoriasActivas = await this.categoriaRepo.find({
      where: { activa: true },
      order: { nombre: 'ASC' },
    });
    const hojaCats = workbook.addWorksheet('Categorias_Validas');
    hojaCats.columns = [
      { header: 'nombre', key: 'nombre', width: 30 },
      { header: 'id', key: 'id', width: 40 },
    ];
    hojaCats.getRow(1).font = { bold: true };
    for (const cat of categoriasActivas) {
      hojaCats.addRow({ nombre: cat.nombre, id: cat.id });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  async importarProductosExcel(usuarioId: string, fileBuffer: Buffer) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    await this.validarTiendaNoSuspendida(usuarioId);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(fileBuffer as any);

    const hojasConfig: Array<{ nombre: string; tipoFijo: TipoItem }> = [
      { nombre: 'Perecibles', tipoFijo: TipoItem.PERECIBLE },
      { nombre: 'No_Perecibles', tipoFijo: TipoItem.NO_PERECIBLE },
      { nombre: 'Servicios', tipoFijo: TipoItem.SERVICIO },
    ];

    const hojasEncontradas = hojasConfig
      .map((cfg) => ({ hoja: workbook.getWorksheet(cfg.nombre), tipoFijo: cfg.tipoFijo, nombre: cfg.nombre }))
      .filter((item): item is { hoja: ExcelJS.Worksheet; tipoFijo: TipoItem; nombre: string } => Boolean(item.hoja));

    if (hojasEncontradas.length === 0) {
      throw new BadRequestException(
        'El Excel debe contener al menos una de las hojas: Perecibles, No_Perecibles o Servicios.',
      );
    }

    const contexto = await this.contextoImportacion();
    const productosValidos: ProductoEntity[] = [];
    const errores: ErrorImportacion[] = [];
    let totalFilas = 0;

    for (const { hoja, tipoFijo, nombre: nombreHoja } of hojasEncontradas) {
      const encabezados = new Map<string, number>();
      hoja.getRow(1).eachCell((cell: ExcelJS.Cell, colNumber: number) => {
        const clave = this.extraerTextoCelda(cell.value).toLowerCase();
        if (clave) encabezados.set(clave, colNumber);
      });

      const faltantes = ['nombre', 'descripcion', 'precio'].filter((c) => !encabezados.has(c));
      if (faltantes.length > 0) {
        errores.push({
          hoja: nombreHoja,
          fila: 1,
          nombre: '(encabezados)',
          errores: [`Faltan columnas obligatorias: ${faltantes.join(', ')}.`],
        });
        continue;
      }

      for (let rowNum = 2; rowNum <= hoja.rowCount; rowNum++) {
        const row = hoja.getRow(rowNum);
        const leer = (col: string): string => {
          const idx = encabezados.get(col);
          return idx ? this.extraerTextoCelda(row.getCell(idx).value) : '';
        };
        if (!leer('nombre') && !leer('descripcion') && !leer('precio')) continue;
        totalFilas++;

        const resultado = this.validarFilaImportacion(leer, tipoFijo, perfil.id, contexto);
        if (resultado.errores.length > 0) {
          errores.push({
            hoja: nombreHoja,
            fila: rowNum,
            nombre: leer('nombre') || '(sin nombre)',
            errores: resultado.errores,
          });
        } else if (resultado.producto) {
          productosValidos.push(resultado.producto);
        }
      }
    }

    return this.guardarImportacion(usuarioId, perfil.id, productosValidos, errores, totalFilas);
  }

  // ==========================================
  // 2.c CARGA MASIVA DE INVENTARIO DESDE CSV
  // ==========================================

  /**
   * Importa un CSV con una fila por producto o servicio. A diferencia del Excel (una hoja
   * por tipo), el CSV es una sola tabla: la columna "tipo" indica PERECIBLE, NO_PERECIBLE
   * o SERVICIO. Acepta coma o punto y coma como separador (Excel en español exporta con ;).
   * Mismas reglas que el Excel: todo o nada, y lo creado queda en revisión del administrador.
   */
  async importarProductosCsv(usuarioId: string, fileBuffer: Buffer) {
    const perfil = await this.getVendedorAutenticado(usuarioId);
    await this.validarTiendaNoSuspendida(usuarioId);

    // UTF-8 por defecto; si no lo es (Excel guarda "CSV" en Windows-1252), se lee como latin1
    // para conservar tildes y eñes.
    const utf8 = fileBuffer.toString('utf8');
    const texto = (utf8.includes('\uFFFD') ? fileBuffer.toString('latin1') : utf8).replace(/^\uFEFF/, '');
    const filas = parsearCsv(texto);
    const encabezado = filas[0]?.map((c) => c.trim().toLowerCase()) ?? [];
    if (encabezado.every((c) => !c)) {
      throw new BadRequestException('El CSV está vacío. La primera fila debe tener los encabezados.');
    }

    const faltantes = ['tipo', 'nombre', 'descripcion', 'precio'].filter((c) => !encabezado.includes(c));
    if (faltantes.length > 0) {
      throw new BadRequestException(
        `Al CSV le faltan columnas obligatorias: ${faltantes.join(', ')}. Descarga la plantilla para ver el formato.`,
      );
    }

    const columnas = new Map(encabezado.map((c, i) => [c, i]));
    const contexto = await this.contextoImportacion();
    const productosValidos: ProductoEntity[] = [];
    const errores: ErrorImportacion[] = [];
    let totalFilas = 0;

    for (let i = 1; i < filas.length; i++) {
      const fila = filas[i];
      const leer = (col: string): string => {
        const idx = columnas.get(col);
        return idx === undefined ? '' : (fila[idx] ?? '').trim();
      };
      if (fila.every((c) => !c.trim())) continue;
      totalFilas++;

      // Número de línea del archivo (la 1 es el encabezado), para que el vendedor la ubique.
      const numeroFila = i + 1;
      const tipoTxt = leer('tipo').toUpperCase().replace(/[\s-]+/g, '_');
      if (!Object.values(TipoItem).includes(tipoTxt as TipoItem)) {
        errores.push({
          hoja: 'CSV',
          fila: numeroFila,
          nombre: leer('nombre') || '(sin nombre)',
          errores: ['tipo debe ser PERECIBLE, NO_PERECIBLE o SERVICIO.'],
        });
        continue;
      }

      const resultado = this.validarFilaImportacion(leer, tipoTxt as TipoItem, perfil.id, contexto);
      if (resultado.errores.length > 0) {
        errores.push({
          hoja: 'CSV',
          fila: numeroFila,
          nombre: leer('nombre') || '(sin nombre)',
          errores: resultado.errores,
        });
      } else if (resultado.producto) {
        productosValidos.push(resultado.producto);
      }
    }

    if (totalFilas === 0) {
      throw new BadRequestException('El CSV no tiene productos: agrega al menos una fila bajo los encabezados.');
    }

    return this.guardarImportacion(usuarioId, perfil.id, productosValidos, errores, totalFilas);
  }

  /** Categorías activas y fecha de hoy, compartidas por todas las filas de una importación. */
  private async contextoImportacion(): Promise<ContextoImportacion> {
    const categorias = await this.categoriaRepo.find({ where: { activa: true } });
    return {
      catPorId: new Map(categorias.map((c) => [c.id.toLowerCase(), c])),
      catPorNombre: new Map(categorias.map((c) => [c.nombre.trim().toLowerCase(), c])),
      hoyEcuador: new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Guayaquil' }).format(new Date()),
    };
  }

  /**
   * Valida una fila de la carga masiva (Excel o CSV) y arma el producto en revisión.
   * `leer` devuelve el texto de una columna por su encabezado (vacío si no existe).
   */
  private validarFilaImportacion(
    leer: (col: string) => string,
    tipo: TipoItem,
    vendedorId: string,
    { catPorId, catPorNombre, hoyEcuador }: ContextoImportacion,
  ): { errores: string[]; producto?: ProductoEntity } {
    const erroresFila: string[] = [];
    const nombre = leer('nombre');
    const descripcion = leer('descripcion');

    if (!nombre) erroresFila.push('El nombre es obligatorio.');
    else if (nombre.length > 150) erroresFila.push('El nombre supera los 150 caracteres.');

    if (!descripcion) erroresFila.push('La descripción es obligatoria.');
    else if (descripcion.length > 1000) {
      erroresFila.push('La descripción supera los 1000 caracteres.');
    }

    const precio = this.parsearNumero(leer('precio'));
    if (!Number.isFinite(precio) || precio <= 0 || precio > 999999.99) {
      erroresFila.push('El precio debe ser un número mayor a 0.');
    }

    const tarifaIvaTxt = leer('tarifa_iva');
    const tarifaIva = tarifaIvaTxt === '' ? 15 : Number(tarifaIvaTxt);
    if (tarifaIva !== 0 && tarifaIva !== 15) {
      erroresFila.push('tarifa_iva solo puede ser 0 o 15.');
    }

    const categoriaTxt = leer('categoria');
    let categoriaId = CATEGORIA_GENERAL;
    let categoriaNombre: string | null = null;
    if (categoriaTxt && categoriaTxt !== CATEGORIA_GENERAL) {
      const key = categoriaTxt.toLowerCase();
      const encontrada = catPorId.get(key) ?? catPorNombre.get(key);
      if (!encontrada) {
        erroresFila.push(`La categoría "${categoriaTxt}" no existe o está desactivada.`);
      } else {
        categoriaId = encontrada.id;
        categoriaNombre = encontrada.nombre;
      }
    }

    let stock: number | null = null;
    let unidadMedida: string | null = null;
    let fechaCaducidad: string | null = null;
    let condicionesAlmacenamiento: string | null = null;
    let duracionServicio: string | null = null;
    let modalidadServicio: ModalidadServicio | null = null;
    let cuposDiarios: number | null = null;

    if (tipo === TipoItem.PERECIBLE || tipo === TipoItem.NO_PERECIBLE) {
      const stockTxt = leer('stock');
      const stockNum = Number(stockTxt);
      if (stockTxt === '' || !Number.isInteger(stockNum) || stockNum < 0) {
        erroresFila.push('stock debe ser un número entero mayor o igual a 0.');
      } else {
        stock = stockNum;
      }

      unidadMedida = leer('unidad_medida');
      if (!unidadMedida) erroresFila.push('unidad_medida es obligatoria.');
      else if (unidadMedida.length > 50) {
        erroresFila.push('unidad_medida no puede superar los 50 caracteres.');
      }
    }

    if (tipo === TipoItem.PERECIBLE) {
      fechaCaducidad = leer('fecha_caducidad');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaCaducidad)) {
        erroresFila.push('fecha_caducidad debe tener formato YYYY-MM-DD.');
      } else if (fechaCaducidad < hoyEcuador) {
        erroresFila.push('fecha_caducidad no puede estar vencida.');
      }

      condicionesAlmacenamiento = leer('condiciones_almacenamiento');
      if (!condicionesAlmacenamiento) {
        erroresFila.push('condiciones_almacenamiento es obligatorio.');
      } else if (condicionesAlmacenamiento.length > 300) {
        erroresFila.push('condiciones_almacenamiento no puede superar los 300 caracteres.');
      }
    }

    if (tipo === TipoItem.SERVICIO) {
      duracionServicio = leer('duracion_servicio');
      if (!duracionServicio) erroresFila.push('duracion_servicio es obligatorio.');
      else if (duracionServicio.length > 50) {
        erroresFila.push('duracion_servicio no puede superar los 50 caracteres.');
      }

      const modTxt = leer('modalidad_servicio').toUpperCase();
      if (!Object.values(ModalidadServicio).includes(modTxt as ModalidadServicio)) {
        erroresFila.push('modalidad_servicio debe ser PRESENCIAL, A_DOMICILIO o VIRTUAL.');
      } else {
        modalidadServicio = modTxt as ModalidadServicio;
      }

      const cuposTxt = leer('cupos_diarios');
      const cuposNum = Number(cuposTxt);
      if (cuposTxt === '' || !Number.isInteger(cuposNum) || cuposNum < 1) {
        erroresFila.push('cupos_diarios debe ser un entero mayor o igual a 1.');
      } else {
        cuposDiarios = cuposNum;
      }
    }

    const imagenUrl = leer('imagen_url');
    if (imagenUrl) {
      try {
        const parsed = new URL(imagenUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          erroresFila.push('imagen_url debe iniciar con http:// o https://');
        }
      } catch {
        erroresFila.push('imagen_url no es una URL válida.');
      }
    }

    if (erroresFila.length > 0) return { errores: erroresFila };

    return {
      errores: [],
      producto: this.productoRepo.create({
        vendedorId,
        categoriaId,
        categoriaNombre: categoriaNombre as any,
        nombre,
        descripcion,
        precio: Number(precio.toFixed(2)),
        tarifaIva,
        tipo,
        estado: EstadoProducto.PENDIENTE_REVISION,
        imagenUrl: imagenUrl || (null as any),
        stock: stock as any,
        unidadMedida: unidadMedida as any,
        fechaCaducidad: fechaCaducidad as any,
        condicionesAlmacenamiento: condicionesAlmacenamiento as any,
        duracionServicio: duracionServicio as any,
        modalidadServicio: modalidadServicio as any,
        cuposDiarios: cuposDiarios as any,
      }),
    };
  }

  /** Guarda la carga masiva: todo o nada, dentro del límite del plan y en una transacción. */
  private async guardarImportacion(
    usuarioId: string,
    vendedorId: string,
    productosValidos: ProductoEntity[],
    errores: ErrorImportacion[],
    totalFilas: number,
  ) {
    // Regla todo o nada: si existe al menos un error, no se guarda ningún producto
    if (errores.length > 0) {
      return {
        totalFilas,
        creados: 0,
        fallidos: errores.length,
        errores,
      };
    }

    // Validar límite de productos del plan activo antes de guardar
    const { plan: planActivo } = await this.getMiTienda(usuarioId);
    if (planActivo && Number.isFinite(planActivo.limiteProductos)) {
      const productosActuales = await this.productoRepo.count({
        where: {
          vendedorId,
          estado: Not(EstadoProducto.DESACTIVADO),
        },
      });
      if (productosActuales + productosValidos.length > planActivo.limiteProductos) {
        const cupoDisponible = Math.max(0, planActivo.limiteProductos - productosActuales);
        throw new BadRequestException(
          `La carga masiva supera el límite de tu plan ${planActivo.nombre} (${planActivo.limiteProductos} productos). Actualmente tienes ${productosActuales} y solo dispones de ${cupoDisponible} cupo(s) disponible(s).`,
        );
      }
    }

    // Si todas las filas son válidas, guardamos en una sola transacción
    const CHUNK_SIZE = 50;
    let creados = 0;

    await this.dataSource.transaction(async (manager) => {
      for (let i = 0; i < productosValidos.length; i += CHUNK_SIZE) {
        const lote = productosValidos.slice(i, i + CHUNK_SIZE);
        const guardados = await manager.save(ProductoEntity, lote);
        creados += guardados.length;
      }
    });

    return {
      totalFilas,
      creados,
      fallidos: 0,
      errores: [],
    };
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

  // ==========================================
  // 4. LIQUIDACIONES Y COMISIONES DEL VENDEDOR
  // ==========================================

  private async getTiendaAutenticada(usuarioId: string): Promise<Tienda> {
    const tienda = await this.tiendaRepo.findOne({ where: { vendedorId: usuarioId } });
    if (!tienda) {
      throw new NotFoundException('Primero configura tu tienda.');
    }
    return tienda;
  }

  async getMisComisiones(usuarioId: string) {
    const tienda = await this.getTiendaAutenticada(usuarioId);
    const redondear = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

    const items = await this.comisionRepo.find({
      where: { tiendaId: tienda.id },
      relations: { tienda: true, pedido: true },
      order: { fechaEmision: 'DESC' },
    });

    const rawPendientes = await this.penalizacionRepo
      .createQueryBuilder('pv')
      .select('COALESCE(SUM(pv.monto), 0)', 'total')
      .where('pv.tiendaId = :tiendaId', { tiendaId: tienda.id })
      .andWhere('pv.estado = :estado', { estado: 'PENDIENTE_DESCUENTO' })
      .getRawOne<{ total: string }>();

    const totalPenalizacionesPendientes = redondear(Number(rawPendientes?.total ?? 0));

    const resumen = items.reduce(
      (acc, it) => {
        const bruto = Number(it.montoBrutoPedido ?? 0);
        const com = Number(it.montoComision ?? 0);
        const neto = Number(it.montoNetoComercio ?? 0);
        const pen = Number(it.montoPenalizaciones ?? 0);

        acc.totalBrutoVendido += bruto;
        acc.totalComisiones += com;
        acc.totalPenalizacionesAplicadas += pen;
        acc.totalNeto += neto;
        if (it.estadoLiquidacion === 'LIQUIDADO') {
          acc.totalLiquidado += neto;
          acc.cantidadLiquidadas += 1;
        } else {
          acc.totalPendiente += neto;
          acc.cantidadPendientes += 1;
        }
        return acc;
      },
      {
        totalBrutoVendido: 0,
        totalComisiones: 0,
        totalPenalizacionesAplicadas: 0,
        totalNeto: 0,
        totalPendiente: 0,
        totalLiquidado: 0,
        cantidadTotal: items.length,
        cantidadPendientes: 0,
        cantidadLiquidadas: 0,
      },
    );

    return {
      resumen: {
        ...resumen,
        totalBrutoVendido: redondear(resumen.totalBrutoVendido),
        totalComisiones: redondear(resumen.totalComisiones),
        totalPenalizacionesAplicadas: redondear(resumen.totalPenalizacionesAplicadas),
        totalPenalizacionesPendientes,
        totalNeto: redondear(resumen.totalNeto),
        totalPendiente: redondear(resumen.totalPendiente),
        totalLiquidado: redondear(resumen.totalLiquidado),
      },
      items: items.map((item) => ({
        id: item.id,
        numeroFacturaPlataforma: item.numeroFacturaPlataforma,
        pedidoId: item.pedidoId,
        numeroPedido: item.pedido?.numeroPedido ?? item.pedidoId,
        montoBrutoPedido: Number(item.montoBrutoPedido),
        porcentajeComision: Number(item.porcentajeComision),
        montoComision: Number(item.montoComision),
        montoPenalizaciones: Number(item.montoPenalizaciones ?? 0),
        montoNetoComercio: Number(item.montoNetoComercio),
        estadoLiquidacion: item.estadoLiquidacion,
        emisorFacturaCliente: item.emisorFacturaCliente,
        fechaEmision: item.fechaEmision,
        fechaLiquidacion: item.fechaLiquidacion,
        facturaSriId: item.facturaSriId ?? null,
        sriNumeroFactura: item.sriNumeroFactura ?? null,
        sriClaveAcceso: item.sriClaveAcceso ?? null,
        sriEstado: item.sriEstado ?? null,
      })),
    };
  }

  /** Verifica que la liquidación pertenezca a la tienda del vendedor logueado. */
  async validarPropiedadComision(usuarioId: string, comisionId: string) {
    const tienda = await this.getTiendaAutenticada(usuarioId);
    const comision = await this.comisionRepo.findOne({
      where: { id: comisionId },
      relations: { tienda: true, pedido: true },
    });

    if (!comision) {
      throw new NotFoundException('La liquidación solicitada no existe.');
    }
    if (comision.tiendaId !== tienda.id) {
      throw new ForbiddenException('No tienes permisos para acceder a esta liquidación.');
    }
    return comision;
  }
}