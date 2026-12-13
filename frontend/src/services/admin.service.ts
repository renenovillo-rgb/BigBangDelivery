import type {
  Categoria,
  EstadoHistoria,
  EstadoTienda,
  EstadoUsuario,
  Pedido,
  PlanSuscripcion,
  SolicitudHistoriaProducto,
  SuscripcionVendedor,
  Tienda,
  Usuario,
} from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

export interface DashboardStats {
  totalUsuarios: number;
  tiendasPendientes: number;
  historiasPendientes: number;
  totalPedidos: number;
}

export interface AdminTienda extends Tienda {
  vendedor?: Pick<Usuario, 'id' | 'nombres' | 'apellidos' | 'email'>;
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

  updateEstadoTienda: (
    id: string,
    estado: EstadoTienda,
    motivo?: string,
  ): Promise<AdminTienda> => {
    // El DTO del backend (UpdateEstadoTiendaDto) usa forbidNonWhitelisted y solo acepta { estado }.
    void motivo;
    return requestJson<AdminTienda>(`/admin/stores/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ estado }),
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

  // Categorías
  getCategorias: (): Promise<Categoria[]> => requestJson<Categoria[]>('/admin/categories'),

  crearCategoria: (data: CreateCategoriaInput): Promise<Categoria> =>
    requestJson<Categoria>('/admin/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCategoria: (id: string, data: UpdateCategoriaInput): Promise<Categoria> =>
    requestJson<Categoria>(`/admin/categories/${id}`, {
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

  // Suscripciones
  getSuscripciones: (): Promise<AdminSuscripcion[]> =>
    requestJson<AdminSuscripcion[]>('/admin/subscriptions'),
};
