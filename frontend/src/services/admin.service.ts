import type { EstadoPagoDetalle, PagoApi } from '../components/pagos';
import type {
  Categoria,
  EmisorFacturaCliente,
  EstadoHistoria,
  EstadoLiquidacionComision,
  EstadoTienda,
  EstadoUsuario,
  Pedido,
  PlanSuscripcion,
  Producto,
  SolicitudHistoriaProducto,
  SuscripcionVendedor,
  Tienda,
  Usuario,
} from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

/** Pago con el número de pedido, para la conciliación. */
export interface AdminPago extends PagoApi {
  numeroPedido: string | null;
  estadoPedido: string | null;
  tiendaId: string;
  checkoutId: string;
  intento: number;
}

export interface DashboardStats {
  totalUsuarios: number;
  tiendasPendientes: number;
  historiasPendientes: number;
  totalPedidos: number;
  productosPendientes: number;
}

/** Estados que se pueden listar en la moderación de productos. */
export type EstadoModeracionProducto = 'PENDIENTE_REVISION' | 'PUBLICADO' | 'RECHAZADO';

/** Producto en la cola de moderación, con su vendedor y su tienda. */
export interface AdminProducto extends Omit<Producto, 'tiendaId'> {
  pausado?: boolean;
  revisadoPor?: string | null;
  fechaRevision?: string | null;
  vendedor?: { id: string; nombreComercial?: string | null; nombreCompleto: string };
  tienda?: Pick<Tienda, 'id' | 'nombreComercial' | 'estado'> | null;
}

export interface AdminTienda extends Tienda {
  vendedor?: Pick<Usuario, 'id' | 'nombres' | 'apellidos' | 'email'>;
}

export type EstadoSolicitudPerfil = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';

/**
 * Respuesta al cambiar el estado de una tienda o categoría: incluye cuántos productos
 * publicados dejan de verse (o vuelven a verse) en el catálogo con ese cambio.
 */
export type ConProductosAfectados<T> = T & { productosPublicados?: number };

export type AccionAuditoria =
  | 'TIENDA_ESTADO'
  | 'HISTORIA_MODERADA'
  | 'CATEGORIA_CREADA'
  | 'CATEGORIA_ACTUALIZADA'
  | 'USUARIO_ESTADO'
  | 'PEDIDO_CANCELADO'
  | 'PRODUCTO_MODERADO'
  | 'COMISION_LIQUIDADA'
  | 'PERFIL_SOLICITUD_MODERADA';

export interface RegistroAuditoria {
  id: string;
  adminId: string | null;
  admin?: Pick<Usuario, 'id' | 'nombres' | 'apellidos'> | null;
  accion: AccionAuditoria;
  entidad: 'tienda' | 'historia' | 'categoria' | 'usuario' | 'pedido' | 'producto' | 'comision' | 'solicitud_perfil';
  entidadId: string;
  detalle: Record<string, unknown>;
  fecha: string;
}

export interface AdminSolicitudPerfil {
  id: string;
  vendedorId: string;
  campoAModificar: string;
  valorActual: string;
  nuevoValor: string;
  justificacion: string;
  estado: EstadoSolicitudPerfil;
  respuestaAdmin?: string | null;
  fechaCreacion: string;
  fechaActualizacion: string;
  vendedor?: {
    id: string;
    nombreComercial?: string | null;
    email?: string | null;
    identificacionFiscal?: string | null;
  };
}

export type AdminUsuario = Omit<Usuario, 'numeroCedula' | 'telefono'> & {
  numeroCedula?: string;
  telefono?: string;
};

export type AdminPedido = Omit<
  Pedido,
  'identificacionCliente' | 'emailCliente' | 'telefonoCliente' | 'direccionEntrega' | 'items'
> & {
  identificacionCliente?: string;
  emailCliente?: string;
  telefonoCliente?: string;
  direccionEntrega?: string;
  items?: Pedido['items'];
  tienda?: Tienda;
  comprador?: Pick<Usuario, 'id' | 'nombres' | 'apellidos'>;
};

export interface CancelarPedidoResponse {
  message: string;
  requiereReembolso: boolean;
  pedido: Pick<Pedido, 'id' | 'numeroPedido' | 'estadoPedido' | 'estadoPago' | 'total'>;
}

export interface AdminSuscripcion extends SuscripcionVendedor {
  tienda?: Tienda;
  plan?: PlanSuscripcion;
}

export interface AdminLiquidacionComision {
  id: string;
  numeroFacturaPlataforma: string;
  pedidoId: string;
  tiendaId: string;
  montoBrutoPedido: number;
  porcentajeComision: number;
  montoComision: number;
  montoNetoComercio: number;
  emisorFacturaCliente: EmisorFacturaCliente;
  estadoLiquidacion: EstadoLiquidacionComision;
  fechaEmision: string;
  fechaLiquidacion: string | null;
  facturaSriId?: string | null;
  sriNumeroFactura?: string | null;
  sriClaveAcceso?: string | null;
  sriEstado?: string | null;
  montoPenalizaciones?: number;
  penalizacionesPendientesTienda?: number;
  tienda?: {
    id: string;
    nombreComercial: string;
    ruc: string;
    emailComercial: string;
    telefono: string;
    direccion: string;
  };
  pedido?: {
    id: string;
    numeroPedido: string;
    subtotal: number;
    descuento: number;
    montoIva: number;
    costoEnvio: number;
    total: number;
    medioPago: string;
    estadoPedido: string;
    estadoPago: string;
    fechaCreacion: string;
  };
}

export interface AdminResumenComisiones {
  totalBrutoVendido: number;
  totalComisionesPlataforma: number;
  totalNetoComercios: number;
  totalPendienteLiquidar: number;
  totalLiquidado: number;
  cantidadLiquidaciones: number;
  cantidadPendientes: number;
  cantidadLiquidadas: number;
}

export interface AdminComisionesResponse {
  resumen: AdminResumenComisiones;
  items: AdminLiquidacionComision[];
}

export interface CreateCategoriaInput {
  nombre: string;
  descripcion?: string;
  icono?: string;
}

export interface UpdateCategoriaInput {
  nombre?: string;
  descripcion?: string;
  icono?: string;
  activa?: boolean;
}

const getHeaders = (): HeadersInit => {
  const token = localStorage.getItem('tokenAcceso');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

function parseBackendError(raw: string, status: number, path: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return `Error ${status} al consultar ${path}`;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      const msg = (parsed as { message?: unknown }).message;
      if (Array.isArray(msg)) return msg.map(String).join('. ');
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
  } catch {
    // Respuesta en texto plano
  }
  return trimmed;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...getHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    localStorage.removeItem('tokenAcceso');
    localStorage.removeItem('usuario');
    throw new Error('Tu sesión ha expirado o no has iniciado sesión como administrador.');
  }

  if (res.status === 403) {
    throw new Error('No tienes permisos de administrador para realizar esta acción.');
  }

  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    throw new Error(parseBackendError(raw, res.status, path));
  }

  return res.json() as Promise<T>;
}

export const adminService = {
  getDashboardStats: (): Promise<DashboardStats> =>
    requestJson<DashboardStats>('/admin/dashboard-stats'),

  // Tiendas
  getTiendas: (): Promise<AdminTienda[]> => requestJson<AdminTienda[]>('/admin/stores'),

  /** `motivo` es obligatorio al suspender: el backend lo guarda en la bitácora. */
  updateEstadoTienda: (
    id: string,
    estado: EstadoTienda,
    motivo?: string,
  ): Promise<ConProductosAfectados<AdminTienda>> => {
    const motivoLimpio = motivo?.trim();
    return requestJson<ConProductosAfectados<AdminTienda>>(`/admin/stores/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ estado, ...(motivoLimpio ? { motivo: motivoLimpio } : {}) }),
    });
  },

  // Historias
  getHistorias: (): Promise<SolicitudHistoriaProducto[]> =>
    requestJson<SolicitudHistoriaProducto[]>('/admin/stories'),

  moderarHistoria: (
    id: string,
    estado: EstadoHistoria,
    observacionesAdmin?: string,
  ): Promise<SolicitudHistoriaProducto> => {
    const trimmedObs = observacionesAdmin?.trim();
    return requestJson<SolicitudHistoriaProducto>(`/admin/stories/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({
        estado,
        ...(trimmedObs ? { observacionesAdmin: trimmedObs } : {}),
      }),
    });
  },

  // Moderación de productos
  getProductosModeracion: (
    estado: EstadoModeracionProducto = 'PENDIENTE_REVISION',
  ): Promise<AdminProducto[]> =>
    requestJson<AdminProducto[]>(`/admin/products?estado=${estado}`),

  /** APROBAR publica un producto en revisión; RECHAZAR lo rechaza o retira uno publicado (motivo obligatorio). */
  moderarProducto: (
    id: string,
    decision: 'APROBAR' | 'RECHAZAR',
    motivo?: string,
  ): Promise<AdminProducto> => {
    const motivoLimpio = motivo?.trim();
    return requestJson<AdminProducto>(`/admin/products/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, ...(motivoLimpio ? { motivo: motivoLimpio } : {}) }),
    });
  },

  // Categorías
  getCategorias: (): Promise<Categoria[]> => requestJson<Categoria[]>('/admin/categories'),

  crearCategoria: (data: CreateCategoriaInput): Promise<Categoria> =>
    requestJson<Categoria>('/admin/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCategoria: (
    id: string,
    data: UpdateCategoriaInput,
  ): Promise<ConProductosAfectados<Categoria>> =>
    requestJson<ConProductosAfectados<Categoria>>(`/admin/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Usuarios
  getUsuarios: (): Promise<AdminUsuario[]> => requestJson<AdminUsuario[]>('/admin/users'),

  updateEstadoUsuario: (id: string, estado: EstadoUsuario): Promise<AdminUsuario> =>
    requestJson<AdminUsuario>(`/admin/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ estado }),
    }),

  // Pedidos
  getPedidos: (): Promise<AdminPedido[]> => requestJson<AdminPedido[]>('/admin/orders'),

  cancelarPedido: (id: string): Promise<CancelarPedidoResponse> =>
    requestJson<CancelarPedidoResponse>(`/admin/orders/${id}/cancel`, {
      method: 'PATCH',
    }),

  // Bitácora de acciones administrativas
  getAuditoria: (limit = 20): Promise<RegistroAuditoria[]> =>
    requestJson<RegistroAuditoria[]>(`/admin/audit?limit=${limit}`),

  // Suscripciones
  getSuscripciones: (): Promise<AdminSuscripcion[]> =>
    requestJson<AdminSuscripcion[]>('/admin/subscriptions'),

  // Comisiones y facturas internas de plataforma
  getComisiones: (): Promise<AdminComisionesResponse> =>
    requestJson<AdminComisionesResponse>('/admin/commissions'),

  liquidarComision: (id: string): Promise<AdminLiquidacionComision> =>
    requestJson<AdminLiquidacionComision>(`/admin/commissions/${id}/liquidate`, {
      method: 'PATCH',
    }),

  // Pagos y conciliación (pasarela, diagrama 4.2)
  getPagos: (estado?: EstadoPagoDetalle): Promise<AdminPago[]> =>
    requestJson<AdminPago[]>(`/admin/pagos${estado ? `?estado=${estado}` : ''}`),

  conciliarPago: (id: string, nota: string): Promise<PagoApi> =>
    requestJson<PagoApi>(`/admin/pagos/${id}/conciliar`, {
      method: 'PATCH',
      body: JSON.stringify({ nota }),
    }),

  // Solicitudes de cambio fiscal y perfil
  getSolicitudesPerfil: (): Promise<AdminSolicitudPerfil[]> =>
    requestJson<AdminSolicitudPerfil[]>('/admin/profile-requests'),

  moderarSolicitudPerfil: (
    id: string,
    estado: 'APROBADA' | 'RECHAZADA',
    respuestaAdmin?: string,
  ): Promise<AdminSolicitudPerfil> => {
    const trimmed = respuestaAdmin?.trim();
    return requestJson<AdminSolicitudPerfil>(`/admin/profile-requests/${id}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify({
        estado,
        ...(trimmed ? { respuestaAdmin: trimmed } : {}),
      }),
    });
  },

  descargarPdfComision: async (id: string, numeroFactura: string): Promise<void> => {
    const res = await fetch(`${API_URL}/admin/commissions/${id}/pdf`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (res.status === 401) {
      localStorage.removeItem('tokenAcceso');
      localStorage.removeItem('usuario');
      throw new Error('Tu sesión ha expirado o no has iniciado sesión como administrador.');
    }
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      throw new Error(parseBackendError(raw, res.status, `/admin/commissions/${id}/pdf`));
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `comision-${numeroFactura}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  emitirSriComision: async (id: string) => {
    const res = await fetch(`${API_URL}/admin/commissions/${id}/emit-sri`, {
      method: 'POST',
      headers: getHeaders(),
    });

    if (res.status === 401) {
      localStorage.removeItem('tokenAcceso');
      localStorage.removeItem('usuario');
      throw new Error('Tu sesión ha expirado o no has iniciado sesión como administrador.');
    }
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      throw new Error(parseBackendError(raw, res.status, `/admin/commissions/${id}/emit-sri`));
    }

    return res.json();
  },

  descargarRideComision: async (id: string, numeroFactura: string): Promise<void> => {
    const res = await fetch(`${API_URL}/admin/commissions/${id}/sri-pdf`, {
      method: 'GET',
      headers: getHeaders(),
    });

    if (res.status === 401) {
      localStorage.removeItem('tokenAcceso');
      localStorage.removeItem('usuario');
      throw new Error('Tu sesión ha expirado o no has iniciado sesión como administrador.');
    }
    if (!res.ok) {
      const raw = await res.text().catch(() => '');
      throw new Error(parseBackendError(raw, res.status, `/admin/commissions/${id}/sri-pdf`));
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RIDE-COM-${numeroFactura}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
