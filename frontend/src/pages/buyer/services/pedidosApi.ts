import { extractNestErrorMessage } from '../../utils/nestError';
import type { EstadoPedido, EstadoPago, EventoHistorialPedido } from '../../../types';

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/api';

/** Medios de pago aceptados: sin pasarela de pagos no se envían datos de tarjeta. */
export type MedioPagoApi = 'transferencia' | 'efectivo';

export interface CrearPedidoPayload {
  items: { productoId: string; cantidad: number }[];
  facturacion: { identificacion: string; nombre: string; telefono: string; direccion: string };
  medioPago: MedioPagoApi;
  cupon?: string;
  notas?: string;
}

export interface LineaPedidoApi {
  id: string;
  productoId: string | null;
  nombreProducto: string;
  unidadMedida: string | null;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  descuento: number;
  tarifaIva: number;
  valorIva: number;
}

export interface PedidoApi {
  id: string;
  numeroPedido: string;
  tiendaId: string;
  tienda?: { id: string; nombreComercial: string; telefono: string };
  nombreCliente: string;
  identificacionCliente: string;
  emailCliente: string;
  telefonoCliente: string;
  direccionEntrega: string;
  subtotal: number;
  descuento: number;
  montoIva: number;
  costoEnvio: number;
  total: number;
  medioPago: MedioPagoApi;
  estadoPedido: EstadoPedido;
  estadoPago: EstadoPago;
  notas: string | null;
  motivoCancelacion: string | null;
  canceladoPor: 'comprador' | 'vendedor' | 'admin' | null;
  historialEstados?: EventoHistorialPedido[];
  fechaCreacion: string;
  items: LineaPedidoApi[];
}

export interface ValidacionCuponApi {
  valido: boolean;
  porcentaje: number;
  motivo?: string;
}

export async function request<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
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

export const pedidosApi = {
  /** Crea un pedido por tienda a partir del carrito. */
  crear: (token: string, payload: CrearPedidoPayload) =>
    request<{ pedidos: PedidoApi[] }>(token, '/comprador/pedidos', { method: 'POST', body: JSON.stringify(payload) }),

  listar: (token: string) => request<PedidoApi[]>(token, '/comprador/pedidos'),

  /** Valida si el cupón aplica al subtotal actual y al historial del comprador. */
  validarCupon: (token: string, codigo: string, subtotal: number) =>
    request<ValidacionCuponApi>(
      token,
      `/comprador/pedidos/validar-cupon?codigo=${encodeURIComponent(codigo.trim().toUpperCase())}&subtotal=${encodeURIComponent(String(subtotal))}`,
    ),

  /** Solo mientras el vendedor no lo haya confirmado. */
  cancelar: (token: string, id: string, motivo?: string) =>
    request<PedidoApi>(token, `/comprador/pedidos/${id}/cancelar`, {
      method: 'PATCH',
      body: JSON.stringify(motivo ? { motivo } : {}),
    }),
};
