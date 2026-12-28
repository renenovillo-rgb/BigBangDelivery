/**
 * Contrato que cumple cualquier pasarela (simulada, PayPal, Kushki…). El flujo de pagos
 * solo habla con esta interfaz: cambiar de proveedor no toca la lógica del checkout.
 */

export interface SolicitudProveedor {
  /** La misma clave produce la misma transacción: reintentar nunca cobra dos veces. */
  claveIdempotencia: string;
  monto: number;
  /** Solo lo usa el proveedor simulado para decidir el resultado. */
  escenario?: string | null;
  /** Momento en que se pidió la autorización (el simulado lo usa para resolver la verificación). */
  creadoEn: Date;
}

export type ResultadoAutorizacion =
  | { resultado: 'APROBADA'; referencia: string; vence: Date }
  | { resultado: 'RECHAZADA'; motivo: string };

/** Respuesta de "consultar la transacción" tras una falta de respuesta (idempotencia). */
export type ResultadoConsulta =
  | { resultado: 'AUTORIZADA'; referencia: string; vence: Date }
  | { resultado: 'NO_EXISTE' }
  | { resultado: 'DESCONOCIDO' };

/** El proveedor no respondió a tiempo: NO significa rechazo, hay que consultar. */
export class ProveedorSinRespuestaError extends Error {
  constructor(mensaje = 'El proveedor de pagos no respondió a tiempo.') {
    super(mensaje);
    this.name = 'ProveedorSinRespuestaError';
  }
}

export interface ProveedorPagos {
  readonly nombre: string;
  autorizar(solicitud: SolicitudProveedor): Promise<ResultadoAutorizacion>;
  consultar(solicitud: SolicitudProveedor): Promise<ResultadoConsulta>;
  capturar(referencia: string, monto: number): Promise<void>;
  liberar(referencia: string): Promise<void>;
  reembolsar(referencia: string, monto: number): Promise<void>;
}

export const PROVEEDOR_PAGOS = Symbol('PROVEEDOR_PAGOS');
