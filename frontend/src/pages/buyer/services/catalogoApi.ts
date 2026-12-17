import { extractNestErrorMessage } from '../../utils/nestError';

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/api';

/** Datos públicos de la tienda (GET /catalogo/productos). */
export interface TiendaPublica {
  id: string;
  nombreComercial: string;
  descripcion: string;
  direccion: string;
  horarioAtencion: string | null;
  logotipoUrl: string | null;
  categoriaPrincipal: string;
  desde: string;
  /** false: cerrada por ahora, no recibe pedidos ni solicitudes */
  abierta?: boolean;
}

export interface ProductoCatalogo {
  id: string;
  nombre: string;
  descripcion: string;
  precio: number;
  tarifaIva: number;
  tipo: 'PERECIBLE' | 'NO_PERECIBLE' | 'SERVICIO';
  imagenUrl: string | null;
  categoriaId: string;
  categoriaNombre: string | null;
  stock: number | null;
  unidadMedida: string | null;
  fechaCaducidad: string | null;
  condicionesAlmacenamiento: string | null;
  duracionServicio: string | null;
  modalidadServicio: string | null;
  cuposDiarios: number | null;
  tienda: TiendaPublica;
}

export interface PaginaCatalogo {
  items: ProductoCatalogo[];
  total: number;
  page: number;
  limit: number;
}

export interface CategoriaCatalogo {
  id: string;
  nombre: string;
  descripcion?: string | null;
  icono?: string | null;
}

/** Rutas públicas: no envían token. */
async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`);
  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Sin cuerpo JSON
    }
    throw new Error(extractNestErrorMessage(body, `Error ${response.status} en el servidor.`));
  }
  return (await response.json()) as T;
}

/** Máximo que devuelve el backend por página. */
const LIMITE = 100;

export const catalogoApi = {
  getCategorias: () => get<CategoriaCatalogo[]>('/catalogo/categorias'),

  /** Primera página del catálogo (hasta 100 ítems): el filtrado fino se hace en pantalla. */
  getProductos: (tipo: 'productos' | 'servicios') =>
    get<PaginaCatalogo>(`/catalogo/productos?tipo=${tipo}&limit=${LIMITE}`),

  /** Detalle individual de un producto o servicio público por su UUID. */
  getProducto: (id: string) => get<ProductoCatalogo>(`/catalogo/productos/${id}`),
};
