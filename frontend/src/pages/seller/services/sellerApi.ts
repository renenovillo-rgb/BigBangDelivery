import { extractNestErrorMessage } from '../../utils/nestError';
import type {
  ModalidadServicio,
  Pedido,
  PerfilVendedor,
  PlanSuscripcion,
  Producto,
  SolicitudActualizacionPerfil,
  SolicitudHistoriaProducto,
  SolicitudServicio,
  SuscripcionVendedor,
  TarifaIva,
  Tienda,
  TipoItem,
} from '../../../types';

/** Respuesta del prestador a una solicitud de servicio. */
export interface RespuestaSolicitud {
  precioAcordado?: number;
  mensaje?: string;
  motivo?: string;
}

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/api';

export interface ProductPayload {
  nombre: string;
  descripcion: string;
  precio: number;
  tarifaIva?: TarifaIva;
  categoriaId?: string;
  categoriaNombre?: string;
  tipo: TipoItem;
  stock?: number;
  unidadMedida?: string;
  fechaCaducidad?: string;
  condicionesAlmacenamiento?: string;
  duracionServicio?: string;
  modalidadServicio?: ModalidadServicio;
  cuposDiarios?: number;
  imagenUrl?: string;
  /** true guarda como borrador; false u omitido lo envía a revisión del administrador. */
  borrador?: boolean;
}

export type MotivoPenalizacion = 'CANCELACION_VENDEDOR' | 'SIN_RESPUESTA';
export type EstadoPenalizacion = 'PENDIENTE_DESCUENTO' | 'APLICADA' | 'CONDONADA';

export interface PenalizacionVendedor {
  id: string;
  pedidoId: string;
  numeroPedido: string;
  motivo: MotivoPenalizacion;
  monto: number;
  estado: EstadoPenalizacion;
  detalle: string | null;
  fechaCreacion: string;
}

export interface PenalizacionesResponse {
  totalPendiente: number;
  penalizaciones: PenalizacionVendedor[];
}

export interface EmitirNotaCreditoPayload {
  motivo: string;
  /** Opcional: indica si se debe reponer el stock de los productos devueltos. */
  reponerStock?: boolean;
}

export interface SellerComision {
  id: string;
  numeroFacturaPlataforma: string;
  numeroPedido: string;
  montoBrutoPedido: number;
  porcentajeComision: number;
  montoComision: number;
  montoNetoComercio: number;
  estadoLiquidacion: 'PENDIENTE' | 'LIQUIDADO';
  fechaEmision: string;
  fechaLiquidacion: string | null;
  facturaSriId: string | null;
  sriNumeroFactura: string | null;
  sriEstado: string | null;
  montoPenalizaciones?: number;
}

export interface ResumenComisiones {
  totalBrutoVendido: number;
  totalComisiones: number;
  totalNeto: number;
  totalPendiente: number;
  totalLiquidado: number;
  cantidadTotal: number;
  cantidadPendientes: number;
  cantidadLiquidadas: number;
  totalPenalizacionesPendientes?: number;
  totalPenalizacionesAplicadas?: number;
}

export interface SellerComisionesResponse {
  resumen: ResumenComisiones;
  items: SellerComision[];
}

export interface CreateStoryPayload {
  productoId: string;
  historiaPropuesta: string;
  mediaUrl?: string;
}

export interface UpdateStoryPayload {
  historiaPropuesta?: string;
  mediaUrl?: string;
}

export interface CreateProfileChangePayload {
  campoAModificar: SolicitudActualizacionPerfil['campoAModificar'];
  nuevoValor: string;
  justificacion: string;
}

export interface ItemFacturaSriPayload {
  codigoPrincipal: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  descuento?: number;
  tarifaIva?: 0 | 15;
}

export interface EmitirFacturaPruebaPayload {
  clienteTipoIdentificacion: '04' | '05' | '06' | '07';
  clienteIdentificacion: string;
  clienteRazonSocial: string;
  clienteEmail?: string;
  clienteDireccion?: string;
  formaPago?: '01' | '19' | '20';
  items: ItemFacturaSriPayload[];
}

 export interface ImportarExcelError {
  hoja: string;
  fila: number;
  nombre?: string,
  errores: string[];
}

export interface ImportarExcelResultado {
  totalFilas: number;
  creados: number;
  fallidos: number;
  errores: ImportarExcelError[];
}

/** Sube un archivo de carga masiva (campo "archivo", como espera FileInterceptor). */
async function subirArchivoInventario(
  ruta: 'importar-excel' | 'importar-csv',
  archivo: File,
  descripcion: string,
): Promise<ImportarExcelResultado> {
  const token =
    localStorage.getItem('tokenAcceso') ??
    localStorage.getItem('access_token') ??
    localStorage.getItem('token');

  const formData = new FormData();
  formData.append('archivo', archivo);

  const response = await fetch(`${API_BASE_URL}/vendedor/productos/${ruta}`, {
    method: 'POST',
    // Sin 'Content-Type': fetch pone el boundary de multipart/form-data
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });

  if (!response.ok) {
    let errorBody: unknown = null;
    try {
      errorBody = await response.json();
    } catch {
      // Sin cuerpo JSON
    }
    throw new Error(
      extractNestErrorMessage(errorBody, `Error ${response.status} al importar ${descripcion}.`),
    );
  }

  return (await response.json()) as ImportarExcelResultado;
}

/** Solo conserva URLs http/https válidas; devuelve undefined si está vacía o es Base64. */
function sanitizeHttpUrl(url?: string): string | undefined {
  const clean = url?.trim();
  if (!clean) return undefined;
  return /^https?:\/\//i.test(clean) ? clean : undefined;
}

/** Filtra estrictamente las propiedades aceptadas por CreateProductDto / UpdateProductDto. */
function sanitizeProductPayload(dto: Partial<ProductPayload>): Partial<ProductPayload> {
  const clean: Partial<ProductPayload> = {};
  if (dto.nombre !== undefined) clean.nombre = dto.nombre.trim();
  if (dto.descripcion !== undefined) clean.descripcion = dto.descripcion.trim();
  if (dto.precio !== undefined) clean.precio = Number(dto.precio);
  if (dto.tarifaIva !== undefined) clean.tarifaIva = dto.tarifaIva;
  if (dto.categoriaId?.trim()) clean.categoriaId = dto.categoriaId.trim();
  if (dto.categoriaNombre?.trim()) clean.categoriaNombre = dto.categoriaNombre.trim();
  if (dto.tipo !== undefined) clean.tipo = dto.tipo;

  if (dto.tipo !== 'SERVICIO') {
    if (dto.stock !== undefined) clean.stock = Math.max(0, Math.trunc(Number(dto.stock)));
    if (dto.unidadMedida?.trim()) clean.unidadMedida = dto.unidadMedida.trim();
  }

  if (dto.tipo === 'PERECIBLE') {
    if (dto.fechaCaducidad?.trim()) clean.fechaCaducidad = dto.fechaCaducidad.trim();
    if (dto.condicionesAlmacenamiento?.trim()) {
      clean.condicionesAlmacenamiento = dto.condicionesAlmacenamiento.trim();
    }
  }

  if (dto.tipo === 'SERVICIO') {
    if (dto.duracionServicio?.trim()) clean.duracionServicio = dto.duracionServicio.trim();
    if (dto.modalidadServicio !== undefined) clean.modalidadServicio = dto.modalidadServicio;
    if (dto.cuposDiarios !== undefined) clean.cuposDiarios = Math.max(1, Math.trunc(Number(dto.cuposDiarios)));
  }

  const validUrl = sanitizeHttpUrl(dto.imagenUrl);
  if (validUrl) clean.imagenUrl = validUrl;

  if (dto.borrador !== undefined) clean.borrador = dto.borrador;

  return clean;
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('tokenAcceso') ?? localStorage.getItem('access_token') ?? localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...getAuthHeaders(),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let errorBody: unknown = null;
    try {
      errorBody = await response.json();
    } catch {
      // Sin cuerpo JSON
    }
    throw new Error(extractNestErrorMessage(errorBody, `Error ${response.status} en el servidor.`));
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Categoría activa definida por el administrador (GET /catalogo/categorias). */
export interface CategoriaApi {
  id: string;
  nombre: string;
  descripcion?: string | null;
  icono?: string | null;
}

/** Estado de la cuenta del vendedor: si ya configuró su tienda, su estado y su suscripción real. */
export interface MiTienda {
  configurada: boolean;
  perfil: PerfilVendedor | null;
  tienda: Tienda | null;
  suscripcion?: SuscripcionVendedor | null;
  plan?: PlanSuscripcion | null;
}

export interface AvanzarPedidoOpciones {
  nota?: string;
  evidenciaUrl?: string;
  /** Efectivo o transferencia: monto cobrado al entregar. */
  montoCobrado?: number;
}

export interface ConfigurarTiendaPayload {
  nombreComercial: string;
  identificacionFiscal: string;
  direccionNegocio: string;
  categoriaPrincipalId: string;
  descripcion: string;
  telefono?: string;
  emailContacto?: string;
  horarioAtencion?: string;
  obligadoContabilidad?: boolean;
  contribuyenteRimpe?: boolean;
}

/** Comprobante electrónico real devuelto por GET /api/sri/facturas. */
export interface FacturaSri {
  id: string;
  pedidoId: string | null;
  tipoComprobante: '01' | '04';
  facturaModificadaId: string | null;
  mensajesError: string | null;
  numeroFactura: string;
  claveAcceso: string;
  estadoSri: 'PENDIENTE' | 'FIRMADA' | 'RECIBIDA' | 'AUTORIZADA' | 'DEVUELTA' | 'NO_AUTORIZADA' | 'ANULADA';
  clienteRazonSocial: string;
  clienteIdentificacion: string;
  importeTotal: string; // TypeORM devuelve decimal como string (ej. "11.50")
  fechaEmision: string;
  fechaAutorizacion: string | null;
}

export const sellerApi = {
  // --- TIENDA (configuración inicial) ---
  getMiTienda: () => request<MiTienda>('/vendedor/tienda'),

  // --- FACTURAS Y NOTAS DE CRÉDITO SRI ---
  getFacturasSri: () => request<FacturaSri[]>('/sri/facturas'),

  emitirFacturaSri: (dto: EmitirFacturaPruebaPayload) =>
    request<FacturaSri>('/sri/facturas/emitir-prueba', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  obtenerXmlFacturaSri: async (id: string): Promise<{ xml: string; numeroFactura?: string }> => {
    const response = await fetch(`${API_BASE_URL}/sri/facturas/${id}/xml`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      let errorBody: unknown = null;
      try {
        errorBody = await response.json();
      } catch {
        // Sin cuerpo JSON
      }
      throw new Error(extractNestErrorMessage(errorBody, `Error ${response.status} al obtener XML.`));
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const data = (await response.json()) as {
        xmlAutorizado?: string | null;
        xmlGenerado?: string | null;
        xml?: string | null;
        numeroFactura?: string;
      };
      return {
        xml: data.xmlAutorizado ?? data.xmlGenerado ?? data.xml ?? '',
        numeroFactura: data.numeroFactura,
      };
    }
    return { xml: await response.text() };
  },

  descargarRideFacturaSri: async (id: string): Promise<Blob> => {
    const response = await fetch(`${API_BASE_URL}/sri/facturas/${id}/ride`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      let errorBody: unknown = null;
      try {
        errorBody = await response.json();
      } catch {
        // Sin cuerpo JSON
      }
      throw new Error(
        extractNestErrorMessage(errorBody, `Error ${response.status} al generar el PDF (RIDE).`),
      );
    }
    return response.blob();
  },

  /** Interruptor "Tienda abierta". */
  cambiarApertura: (abierta: boolean) =>
    request<{ abierta: boolean }>('/vendedor/tienda/abierta', { method: 'PATCH', body: JSON.stringify({ abierta }) }),

  configurarTienda: (dto: ConfigurarTiendaPayload) =>
    request<MiTienda>('/vendedor/tienda', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  /** Categorías activas (ruta pública del catálogo). */
  getCategorias: () => request<CategoriaApi[]>('/catalogo/categorias'),

  // --- PERFIL ---
  // El backend responde { perfil, solicitudes }: aquí se devuelve solo el perfil.
  // --- PERFIL ---
  getPerfil: async () =>
    request<{
      perfil: PerfilVendedor;
      solicitudes: SolicitudActualizacionPerfil[];
    }>('/vendedor/perfil'),

  solicitarCambioPerfil: (dto: CreateProfileChangePayload) =>
    request<SolicitudActualizacionPerfil>('/vendedor/perfil/solicitud-cambio', {
      method: 'POST',
      body: JSON.stringify({
        campoAModificar: dto.campoAModificar,
        nuevoValor: dto.nuevoValor.trim(),
        justificacion: dto.justificacion.trim(),
      }),
    }),

  // --- PRODUCTOS ---
  getProductos: (params?: { tipo?: TipoItem; estado?: string }) => {
    const query = new URLSearchParams();
    if (params?.tipo) query.set('tipo', params.tipo);
    if (params?.estado) query.set('estado', params.estado);
    const qs = query.toString();
    return request<Producto[]>(`/vendedor/productos${qs ? `?${qs}` : ''}`);
  },

  createProducto: (dto: ProductPayload) =>
    request<Producto>('/vendedor/productos', {
      method: 'POST',
      body: JSON.stringify(sanitizeProductPayload(dto)),
    }),

  updateProducto: (id: string, dto: Partial<ProductPayload>) =>
    request<Producto>(`/vendedor/productos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(sanitizeProductPayload(dto)),
    }),

  /** Pausa o reanuda un producto aprobado; no pasa otra vez por revisión. */
  pausarProducto: (id: string, pausado: boolean) =>
    request<Producto>(`/vendedor/productos/${id}/pausa`, {
      method: 'PATCH',
      body: JSON.stringify({ pausado }),
    }),

  deleteProducto: (id: string) =>
    request<void>(`/vendedor/productos/${id}`, {
      method: 'DELETE',
    }),

    // --- PEDIDOS ---
    getPedidos: () => request<Pedido[]>('/vendedor/pedidos'),

    /** Avanza un paso: se envía el estado destino, nota operativa opcional y evidencia fotográfica al completar. */
    avanzarPedido: (
    id: string,
    estado: 'CONFIRMADO' | 'EN_PREPARACION' | 'LISTO' | 'COMPLETADO',
    opciones?: AvanzarPedidoOpciones,
    ) =>
    request<Pedido>(`/vendedor/pedidos/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({
        estado,
        ...(opciones?.nota?.trim() ? { nota: opciones.nota.trim() } : {}),
        ...(opciones?.evidenciaUrl?.trim() ? { evidenciaUrl: opciones.evidenciaUrl.trim() } : {}),
        ...(opciones?.montoCobrado !== undefined ? { montoCobrado: opciones.montoCobrado } : {}),
      }),
    }),

    cancelarPedido: (id: string, motivo: string) =>
    request<Pedido>(`/vendedor/pedidos/${id}/cancelar`, { method: 'PATCH', body: JSON.stringify({ motivo }) }),

  // --- SOLICITUDES DE SERVICIO ---
  getSolicitudes: () => request<SolicitudServicio[]>('/vendedor/solicitudes-servicio'),

  getPenalizaciones: () => request<PenalizacionesResponse>('/vendedor/pedidos/penalizaciones'),

  emitirNotaCredito: (pedidoId: string, dto: EmitirNotaCreditoPayload) =>
    request<FacturaSri>(`/vendedor/pedidos/${pedidoId}/nota-credito`, {
      method: 'POST',
      body: JSON.stringify({
        motivo: dto.motivo.trim(),
        ...(dto.reponerStock !== undefined ? { reponerStock: dto.reponerStock } : {}),
      }),
    }),

  // --- LIQUIDACIONES Y COMISIONES ---
  getComisiones: () => request<SellerComisionesResponse>('/vendedor/comisiones'),

  descargarPdfComision: async (id: string): Promise<Blob> => {
    const response = await fetch(`${API_BASE_URL}/vendedor/comisiones/${id}/pdf`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      let errorBody: unknown = null;
      try {
        errorBody = await response.json();
      } catch {
        // Sin cuerpo JSON
      }
      throw new Error(
        extractNestErrorMessage(errorBody, `Error ${response.status} al descargar el documento.`),
      );
    }
    return response.blob();
  },

  descargarRideComision: async (id: string): Promise<Blob> => {
    const response = await fetch(`${API_BASE_URL}/vendedor/comisiones/${id}/sri-pdf`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      let errorBody: unknown = null;
      try {
        errorBody = await response.json();
      } catch {
        // Sin cuerpo JSON
      }
      throw new Error(
        extractNestErrorMessage(errorBody, `Error ${response.status} al descargar el RIDE (SRI).`),
      );
    }
    return response.blob();
  },

  /** Precio acordado (sin IVA) y mensaje al comprador son opcionales. */
  aceptarSolicitud: (id: string, datos: RespuestaSolicitud) =>
    request<SolicitudServicio>(`/vendedor/solicitudes-servicio/${id}/aceptar`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...(datos.precioAcordado !== undefined ? { precioAcordado: datos.precioAcordado } : {}),
        ...(datos.mensaje?.trim() ? { mensaje: datos.mensaje.trim() } : {}),
      }),
    }),

  rechazarSolicitud: (id: string, motivo: string) =>
    request<SolicitudServicio>(`/vendedor/solicitudes-servicio/${id}/rechazar`, { method: 'PATCH', body: JSON.stringify({ motivo }) }),

  completarSolicitud: (id: string) =>
    request<SolicitudServicio>(`/vendedor/solicitudes-servicio/${id}/completar`, { method: 'PATCH' }),

  cancelarSolicitud: (id: string, motivo: string) =>
    request<SolicitudServicio>(`/vendedor/solicitudes-servicio/${id}/cancelar`, { method: 'PATCH', body: JSON.stringify({ motivo }) }),

  // --- HISTORIAS ---
  getHistorias: () => request<SolicitudHistoriaProducto[]>('/vendedor/historias'),

  createHistoria: (dto: CreateStoryPayload) =>
    request<SolicitudHistoriaProducto>('/vendedor/historias', {
      method: 'POST',
      body: JSON.stringify({
        productoId: dto.productoId,
        historiaPropuesta: dto.historiaPropuesta.trim(),
        ...(sanitizeHttpUrl(dto.mediaUrl) ? { mediaUrl: sanitizeHttpUrl(dto.mediaUrl) } : {}),
      }),
    }),

  updateHistoria: (id: string, dto: UpdateStoryPayload) =>
    request<SolicitudHistoriaProducto>(`/vendedor/historias/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...(dto.historiaPropuesta !== undefined ? { historiaPropuesta: dto.historiaPropuesta.trim() } : {}),
        ...(sanitizeHttpUrl(dto.mediaUrl) ? { mediaUrl: sanitizeHttpUrl(dto.mediaUrl) } : {}),
      }),
    }),

    descargarPlantillaExcel: async (): Promise<void> => {
    const token =
      localStorage.getItem('tokenAcceso') ??
      localStorage.getItem('access_token') ??
      localStorage.getItem('token');

    const response = await fetch(`${API_BASE_URL}/vendedor/productos/plantilla-excel`, {
      method: 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    if (!response.ok) {
      let errorBody: unknown = null;
      try {
        errorBody = await response.json();
      } catch {
        // Sin cuerpo JSON
      }
      throw new Error(
        extractNestErrorMessage(errorBody, `Error ${response.status} al descargar la plantilla.`),
      );
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plantilla-productos.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  importarProductosExcel: (archivo: File) => subirArchivoInventario('importar-excel', archivo, 'el Excel'),

  /** CSV con una fila por producto o servicio; la columna "tipo" indica cuál es. */
  importarProductosCsv: (archivo: File) => subirArchivoInventario('importar-csv', archivo, 'el CSV'),
};