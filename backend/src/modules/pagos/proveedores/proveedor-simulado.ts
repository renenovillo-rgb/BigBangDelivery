import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import {
  ProveedorSinRespuestaError,
  type ProveedorPagos,
  type ResultadoAutorizacion,
  type ResultadoConsulta,
  type SolicitudProveedor,
} from './proveedor-pagos';

/**
 * Escenarios de prueba del proveedor simulado. Cubren todas las ramas del diagrama 4.1,
 * incluida la falta de respuesta, que en el sandbox de un proveedor real casi no se puede provocar.
 */
export const ESCENARIOS_PRUEBA = {
  aprobada: 'La autorización se aprueba al instante.',
  rechazada: 'El banco rechaza la autorización (fondos insuficientes).',
  sin_respuesta_aprobada: 'No responde, pero al consultar la transacción sí estaba autorizada.',
  sin_respuesta_rechazada: 'No responde y al consultar la transacción no existe.',
  sin_respuesta_persistente:
    'No responde y la consulta tampoco durante 1 minuto; después aparece autorizada.',
} as const;

export type EscenarioPrueba = keyof typeof ESCENARIOS_PRUEBA;
export const NOMBRES_ESCENARIOS = Object.keys(ESCENARIOS_PRUEBA) as EscenarioPrueba[];

/** Tiempo que tarda en "aparecer" una transacción en el escenario persistente. */
export const DEMORA_VERIFICACION_MS = 60 * 1000;
/** Validez de una preautorización (las tarjetas suelen retenerla unos 7 días). */
export const VALIDEZ_AUTORIZACION_DIAS = 7;

/**
 * Pasarela falsa y sin estado: el resultado depende solo del escenario y de la hora en
 * que se pidió, así que sobrevive a reinicios del servidor. No maneja datos de tarjeta.
 */
@Injectable()
export class ProveedorSimulado implements ProveedorPagos {
  readonly nombre = 'simulado';

  private referencia(clave: string): string {
    return `SIM-${createHash('sha256').update(clave).digest('hex').slice(0, 16).toUpperCase()}`;
  }

  private vence(desde: Date): Date {
    return new Date(desde.getTime() + VALIDEZ_AUTORIZACION_DIAS * 24 * 60 * 60 * 1000);
  }

  async autorizar(s: SolicitudProveedor): Promise<ResultadoAutorizacion> {
    switch (s.escenario) {
      case 'aprobada':
        return { resultado: 'APROBADA', referencia: this.referencia(s.claveIdempotencia), vence: this.vence(s.creadoEn) };
      case 'rechazada':
        return { resultado: 'RECHAZADA', motivo: 'Fondos insuficientes en la tarjeta.' };
      case 'sin_respuesta_aprobada':
      case 'sin_respuesta_rechazada':
      case 'sin_respuesta_persistente':
        throw new ProveedorSinRespuestaError();
      default:
        return { resultado: 'RECHAZADA', motivo: 'Escenario de prueba no reconocido.' };
    }
  }

  async consultar(s: SolicitudProveedor): Promise<ResultadoConsulta> {
    const autorizada: ResultadoConsulta = {
      resultado: 'AUTORIZADA',
      referencia: this.referencia(s.claveIdempotencia),
      vence: this.vence(s.creadoEn),
    };
    switch (s.escenario) {
      case 'aprobada':
      case 'sin_respuesta_aprobada':
        return autorizada;
      case 'sin_respuesta_persistente':
        return Date.now() - s.creadoEn.getTime() >= DEMORA_VERIFICACION_MS
          ? autorizada
          : { resultado: 'DESCONOCIDO' };
      default:
        return { resultado: 'NO_EXISTE' };
    }
  }

  async capturar(_referencia: string, _monto: number): Promise<void> {}

  async liberar(_referencia: string): Promise<void> {}

  async reembolsar(_referencia: string, _monto: number): Promise<void> {}
}
