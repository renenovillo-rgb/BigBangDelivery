import { createContext, useContext } from 'react';
import type {
  PerfilVendedor, Pedido, PlanSuscripcion, Producto, SolicitudActualizacionPerfil,
  SolicitudHistoriaProducto, SolicitudServicio, SuscripcionVendedor, Tienda,
} from '../../types';
import type {
  AvanzarPedidoOpciones,
  CategoriaApi,
  ConfigurarTiendaPayload,
  FacturaSri,
  RespuestaSolicitud,
} from './services/sellerApi';
import type { Seller } from '../buyer/catalog';
import type { ProfileRequest, PublicProfileChanges } from '../../platform/platformData';
import type { ProductForm, SellerSettings } from './sellerData';

export type ChangeField = SolicitudActualizacionPerfil['campoAModificar'];

/**
 * - demo: sin sesión, el panel muestra datos de ejemplo.
 * - cargando: consultando al backend.
 * - sin-tienda: vendedor recién registrado que aún no configura su negocio.
 * - lista: perfil y tienda creados (la tienda puede estar pendiente, aprobada o suspendida).
 */
export type EstadoCuentaVendedor = 'demo' | 'cargando' | 'sin-tienda' | 'lista';

export interface SellerContextValue {
  profile: PerfilVendedor;
  plan: PlanSuscripcion;
  subscription: SuscripcionVendedor;
  /** En modo real indica si la tienda ya tiene una suscripción activa en base de datos */
  tieneSuscripcionReal: boolean;
  settings: SellerSettings;
  storeOpen: boolean;
  facturas: FacturaSri[];
  products: Producto[];
  orders: Pedido[];
  /** Solicitudes de servicio de la tienda (solo con la API; vacío en modo de ejemplo) */
  serviceRequests: SolicitudServicio[];
  stories: SolicitudHistoriaProducto[];
  changeRequests: SolicitudActualizacionPerfil[];
  profileRequests: ProfileRequest[];
  /** Perfil público tal como lo ve el comprador en "Conoce quiénes somos" */
  publicProfile?: Seller;
  /** Categorías activas definidas por el administrador */
  categories: string[];
  /** true si las categorías vienen de la API (el vendedor solo puede elegir una de la lista) */
  categoriasDesdeApi: boolean;
  categoriasApi: CategoriaApi[];
  cuenta: EstadoCuentaVendedor;
  /** Tienda del vendedor en el backend (null en modo demo o sin configurar) */
  miTienda: Tienda | null;
  /** Crea perfil fiscal y tienda (pendiente de aprobación). Devuelve false si falló. */
  configurarTienda: (datos: ConfigurarTiendaPayload) => Promise<boolean>;

  notify: (message: string, tone?: 'ok' | 'error') => void;
  setStoreOpen: (open: boolean) => void | Promise<void>;
  updateSettings: (patch: Partial<SellerSettings>) => void;

  refrescarProductos: () => Promise<void>;

  /**
   * Acepta el pedido. En modo de ejemplo también simula la factura y descuenta el stock;
   * con la API el stock ya se reservó al crear el pedido y la factura aún no se emite.
   */
  confirmOrder: (
    id: string,
    opciones?: AvanzarPedidoOpciones,
  ) => string | undefined | Promise<boolean>;
  advanceOrder: (id: string, opciones?: AvanzarPedidoOpciones) => boolean | Promise<boolean>;
  cancelOrder: (id: string, motivo: string) => void | Promise<void>;
  /** Responde una solicitud de servicio. Devuelve false si el backend la rechazó. */
  respondServiceRequest: (
    id: string,
    accion: 'aceptar' | 'rechazar' | 'completar' | 'cancelar',
    datos?: RespuestaSolicitud,
  ) => Promise<boolean>;

  refrescarFacturas: () => Promise<void>;
  refrescarPedidos: () => Promise<void>;

  /** Devuelve false si no se pudo guardar (por ejemplo, límite del plan). */
  saveProduct: (form: ProductForm, editingId: string | null, asDraft: boolean) => boolean | Promise<boolean>;
  deleteProduct: (id: string) => void;
  togglePublished: (id: string) => void | Promise<void>;
  adjustStock: (id: string, delta: number) => void;

  addStory: (productId: string, historia: string, mediaUrl: string) => void;
  addChangeRequest: (campo: ChangeField, nuevoValor: string, justificacion: string) => void;
  addProfileRequest: (cambios: PublicProfileChanges, justificacion: string) => void;
  updateStory: (storyId: string, historia: string, mediaUrl: string) => boolean | Promise<boolean>;
}

export const SellerContext = createContext<SellerContextValue | null>(null);

export const useSeller = () => {
  const ctx = useContext(SellerContext);
  if (!ctx) throw new Error('useSeller debe usarse dentro de <SellerProvider>');
  return ctx;
};

/* Un ítem cuenta como "stock bajo" si es un producto físico publicado con pocas unidades */
export const isLowStock = (p: Producto, min: number) =>
  p.tipo !== 'SERVICIO' && (p.estado === 'PUBLICADO' || p.estado === 'AGOTADO') && (p.stock ?? 0) <= min;
