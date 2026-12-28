import { extractNestErrorMessage } from '../../utils/nestError';
import type { EstadoPedido, EstadoPago, EventoHistorialPedido } from '../../../types';
import type { EscenarioPrueba, PagoApi } from '../../../components/pagos';

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/api';

/**
 * tarjeta: pasarela con proveedor simulado (preautoriza al confirmar y cobra al entregar).
 * No se envían datos de tarjeta: solo el escenario de prueba.
 */
export type MedioPagoApi = 'tarjeta' | 'transferencia' | 'efectivo';

export interface CrearPedidoPayload {
  items: { productoId: string; cantidad: number }[];
  facturacion: { identificacion: string; nombre: string; telefono: string; direccion: string };
  medioPago: MedioPagoApi;
  /** Mismo valor en cada reintento del checkout: nunca crea dos pedidos ni cobra dos veces. */
  checkoutId: string;
  escenarioPrueba?: EscenarioPrueba;
  /** Efectivo: con cuánto paga el cliente. */
  pagaCon?: number;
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
  pago?: PagoApi | null;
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

/** Códigos de fallo de pago que devuelve el backend (diagrama 4.1). */
export type CodigoErrorPago =
  | 'PAGO_RECHAZADO'
  | 'INTENTOS_AGOTADOS'
  | 'PAGO_EN_VERIFICACION'
  | 'PAGO_EN_PROCESO';

export class ApiError extends Error {
  readonly status: number;
  readonly codigo?: CodigoErrorPago;
  readonly intentosRestantes?: number;

  constructor(message: string, status: number, codigo?: CodigoErrorPago, intentosRestantes?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.codigo = codigo;
    this.intentosRestantes = intentosRestantes;
  }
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
    const datos = (body ?? {}) as { codigo?: CodigoErrorPago; intentosRestantes?: number };
    throw new ApiError(
      extractNestErrorMessage(body, `Error ${response.status} en el servidor.`),
      response.status,
      datos.codigo,
      datos.intentosRestantes,
    );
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
