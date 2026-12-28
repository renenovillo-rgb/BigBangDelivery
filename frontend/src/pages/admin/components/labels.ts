import type {
  EstadoPago,
  EstadoProducto,
  TipoItem,
  EstadoSuscripcion,
  EstadoTienda,
  EstadoUsuario,
  RolUsuario,
} from '../../../types';
import { normalizeEstado } from './utils';
import type { Tone } from './utils';

export interface StatusMeta {
  label: string;
  tone: Tone;
}

export const STORE_STATUS: Record<EstadoTienda, StatusMeta> = {
  aprobado: { label: 'Aprobada', tone: 'green' },
  pendiente: { label: 'Pendiente', tone: 'amber' },
  suspendido: { label: 'Suspendida', tone: 'red' },
};

export const USER_ROLE: Record<RolUsuario, StatusMeta> = {
  comprador: { label: 'Comprador', tone: 'blue' },
  vendedor: { label: 'Vendedor', tone: 'green' },
  administrador: { label: 'Administrador', tone: 'gray' },
};

export const USER_STATUS: Record<EstadoUsuario, StatusMeta> = {
  activo: { label: 'Activo', tone: 'green' },
  inactivo: { label: 'Inactivo', tone: 'gray' },
  pendiente: { label: 'Pendiente', tone: 'amber' },
  suspendido: { label: 'Suspendido', tone: 'red' },
};

export type NormalizedOrderStatus =
  | 'pendiente'
  | 'confirmado'
  | 'en_preparacion'
  | 'listo'
  | 'completado'
  | 'cancelado';

export const ORDER_STATUS: Record<NormalizedOrderStatus, StatusMeta> = {
  pendiente: { label: 'Pendiente', tone: 'amber' },
  confirmado: { label: 'Confirmado', tone: 'blue' },
  en_preparacion: { label: 'En preparación', tone: 'blue' },
  listo: { label: 'Listo', tone: 'teal' },
  completado: { label: 'Completado', tone: 'green' },
  cancelado: { label: 'Cancelado', tone: 'red' },
};

export const PAYMENT_STATUS: Record<EstadoPago, StatusMeta> = {
  pendiente: { label: 'Pago pendiente', tone: 'amber' },
  pagado: { label: 'Pagado', tone: 'green' },
  rechazado: { label: 'Pago rechazado', tone: 'red' },
  reembolsado: { label: 'Reembolsado', tone: 'gray' },
  anulado: { label: 'Sin cobro (anulado)', tone: 'gray' },
};

export type NormalizedStoryStatus =
  | 'en_revision'
  | 'pendiente'
  | 'publicada'
  | 'aprobada'
  | 'rechazada';

export const STORY_STATUS: Record<NormalizedStoryStatus, StatusMeta> = {
  en_revision: { label: 'En revisión', tone: 'amber' },
  pendiente: { label: 'En revisión', tone: 'amber' },
  publicada: { label: 'Publicada', tone: 'green' },
  aprobada: { label: 'Aprobada', tone: 'green' },
  rechazada: { label: 'Rechazada', tone: 'red' },
};

export const PRODUCT_STATUS: Record<EstadoProducto, StatusMeta> = {
  BORRADOR: { label: 'Borrador', tone: 'gray' },
  PENDIENTE_REVISION: { label: 'En revisión', tone: 'amber' },
  PUBLICADO: { label: 'Publicado', tone: 'green' },
  RECHAZADO: { label: 'Rechazado', tone: 'red' },
  AGOTADO: { label: 'Agotado', tone: 'gray' },
  DESACTIVADO: { label: 'Eliminado', tone: 'gray' },
};

export const ITEM_TYPE_LABELS: Record<TipoItem, string> = {
  PERECIBLE: 'Perecible',
  NO_PERECIBLE: 'No perecible',
  SERVICIO: 'Servicio',
};

export const getProductStatus = (estado?: string | null): StatusMeta =>
  PRODUCT_STATUS[(estado ?? '') as EstadoProducto] ?? { label: estado || '—', tone: 'gray' };

export const SUBSCRIPTION_STATUS: Record<EstadoSuscripcion, StatusMeta> = {
  activa: { label: 'Activa', tone: 'green' },
  vencida: { label: 'Vencida', tone: 'amber' },
  cancelada: { label: 'Cancelada', tone: 'red' },
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  '01': 'Efectivo',
  '16': 'Tarjeta de débito',
  '19': 'Tarjeta de crédito',
  '20': 'Transferencia bancaria',
  efectivo: 'Efectivo',
  transferencia: 'Transferencia bancaria',
  tarjeta: 'Tarjeta',
  debito: 'Tarjeta de débito',
  credito: 'Tarjeta de crédito',
};

const FALLBACK_STATUS: StatusMeta = { label: 'Sin estado', tone: 'gray' };

export const getStoreStatus = (estado?: string | null): StatusMeta => {
  const key = normalizeEstado(estado) as EstadoTienda;
  return STORE_STATUS[key] ?? { ...FALLBACK_STATUS, label: estado || 'Sin estado' };
};

export const getUserRole = (rol?: string | null): StatusMeta => {
  const key = normalizeEstado(rol) as RolUsuario;
  return USER_ROLE[key] ?? { ...FALLBACK_STATUS, label: rol || 'Usuario' };
};

export const getUserStatus = (estado?: string | null): StatusMeta => {
  const key = normalizeEstado(estado) as EstadoUsuario;
  return USER_STATUS[key] ?? { ...FALLBACK_STATUS, label: estado || 'Sin estado' };
};

export const getOrderStatus = (estado?: string | null): StatusMeta => {
  const key = normalizeEstado(estado) as NormalizedOrderStatus;
  return ORDER_STATUS[key] ?? { ...FALLBACK_STATUS, label: estado || 'Sin estado' };
};

export const getPaymentStatus = (estado?: string | null): StatusMeta => {
  const key = normalizeEstado(estado) as EstadoPago;
  return PAYMENT_STATUS[key] ?? { ...FALLBACK_STATUS, label: estado || 'Sin estado' };
};

export const getStoryStatus = (estado?: string | null): StatusMeta => {
  const key = normalizeEstado(estado) as NormalizedStoryStatus;
  return STORY_STATUS[key] ?? { ...FALLBACK_STATUS, label: estado || 'Sin estado' };
};

export const getSubscriptionStatus = (estado?: string | null): StatusMeta => {
  const key = normalizeEstado(estado) as EstadoSuscripcion;
  return SUBSCRIPTION_STATUS[key] ?? { ...FALLBACK_STATUS, label: estado || 'Sin estado' };
};

export const getPaymentMethodLabel = (medioPago?: string | null): string => {
  const key = normalizeEstado(medioPago);
  return PAYMENT_METHOD_LABELS[key] ?? medioPago ?? 'Otro medio de pago';
};

export const isPendingStory = (estado?: string | null): boolean => {
  const key = normalizeEstado(estado);
  return key === 'en_revision' || key === 'pendiente';
};

export const isApprovedStory = (estado?: string | null): boolean => {
  const key = normalizeEstado(estado);
  return key === 'publicada' || key === 'aprobada';
};
