import type { Tone } from './utils';

/** Estados del pago (User Flows v2, diagrama 5.2). Debe coincidir con backend/src/modules/pagos/pago-estados.ts. */
export type EstadoPagoDetalle =
  | 'PENDIENTE'
  | 'EN_VERIFICACION'
  | 'RECHAZADO'
  | 'AUTORIZADO'
  | 'LIBERADO'
  | 'CAPTURADO_PARCIAL'
  | 'CAPTURADO'
  | 'REEMBOLSADO'
  | 'POR_COBRAR'
  | 'COBRADO'
  | 'CON_DIFERENCIA'
  | 'ANULADO'
  | 'CONCILIADO';

export interface EventoPago {
  estado: EstadoPagoDetalle;
  fecha: string;
  nota?: string;
}

export interface PagoApi {
  id: string;
  pedidoId: string | null;
  metodo: 'tarjeta' | 'efectivo' | 'transferencia' | string;
  proveedor: string;
  estado: EstadoPagoDetalle;
  monto: number;
  montoCapturado: number;
  montoReembolsado: number;
  pagaCon: number | null;
  cambio: number | null;
  montoCobrado: number | null;
  diferencia: number | null;
  referenciaProveedor: string | null;
  motivoRechazo: string | null;
  autorizacionVence: string | null;
  historial: EventoPago[];
  fechaCreacion: string;
  fechaActualizacion: string;
}

export const PAGO_ESTADO: Record<EstadoPagoDetalle, { label: string; tone: Tone; ayuda: string }> = {
  PENDIENTE: { label: 'Pago pendiente', tone: 'amber', ayuda: 'Se está solicitando la autorización.' },
  EN_VERIFICACION: { label: 'En verificación', tone: 'amber', ayuda: 'El banco no respondió; se está consultando la transacción.' },
  RECHAZADO: { label: 'Pago rechazado', tone: 'red', ayuda: 'El banco no autorizó el cobro.' },
  AUTORIZADO: { label: 'Monto retenido', tone: 'blue', ayuda: 'Preautorizado: se cobra al entregar el pedido.' },
  LIBERADO: { label: 'Retención liberada', tone: 'gray', ayuda: 'El pedido no se entregó: no se cobró nada.' },
  CAPTURADO_PARCIAL: { label: 'Cobro parcial', tone: 'amber', ayuda: 'Se cobró parte del monto por la política de cancelación.' },
  CAPTURADO: { label: 'Cobrado', tone: 'green', ayuda: 'Se cobró el monto a la tarjeta.' },
  REEMBOLSADO: { label: 'Reembolsado', tone: 'gray', ayuda: 'Se devolvió el dinero.' },
  POR_COBRAR: { label: 'Por cobrar', tone: 'amber', ayuda: 'Se cobra al entregar.' },
  COBRADO: { label: 'Cobrado', tone: 'green', ayuda: 'El vendedor registró el cobro.' },
  CON_DIFERENCIA: { label: 'Cobro con diferencia', tone: 'red', ayuda: 'Lo cobrado no cuadra con el total: lo revisa administración.' },
  ANULADO: { label: 'Cobro anulado', tone: 'gray', ayuda: 'El pedido se canceló: no hay nada que cobrar.' },
  CONCILIADO: { label: 'Pagado', tone: 'green', ayuda: 'Cobro verificado y conciliado.' },
};

/** Escenarios del proveedor simulado (backend: proveedores/proveedor-simulado.ts). */
export const ESCENARIOS_PRUEBA = [
  { id: 'aprobada', label: 'Aprobada', descripcion: 'El banco aprueba al instante.' },
  { id: 'rechazada', label: 'Rechazada', descripcion: 'Fondos insuficientes.' },
  { id: 'sin_respuesta_aprobada', label: 'Sin respuesta → aprobada', descripcion: 'El banco no responde, pero la consulta la encuentra autorizada.' },
  { id: 'sin_respuesta_rechazada', label: 'Sin respuesta → no existe', descripcion: 'El banco no responde y la transacción no se registró.' },
  { id: 'sin_respuesta_persistente', label: 'Sin respuesta prolongada', descripcion: 'Queda en verificación 1 minuto y luego aparece aprobada.' },
] as const;

export type EscenarioPrueba = (typeof ESCENARIOS_PRUEBA)[number]['id'];

/** BR-10: monto máximo por pedido para pagar en efectivo (backend: MONTO_MAXIMO_EFECTIVO). */
export const MONTO_MAXIMO_EFECTIVO = 100;
