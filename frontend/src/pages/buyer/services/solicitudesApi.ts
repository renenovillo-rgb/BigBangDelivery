import type { PlazoServicio, SolicitudServicio } from '../../../types';
import { request } from './pedidosApi';

export interface CrearSolicitudPayload {
  servicioId: string;
  plazo: PlazoServicio;
  detalle: string;
  telefono: string;
  /** Obligatoria en servicios a domicilio */
  direccion?: string;
}

/** Solicitudes de servicio del comprador. */
export const solicitudesApi = {
  crear: (token: string, payload: CrearSolicitudPayload) =>
    request<SolicitudServicio>(token, '/comprador/solicitudes-servicio', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listar: (token: string) => request<SolicitudServicio[]>(token, '/comprador/solicitudes-servicio'),

  /** Mientras el servicio no se haya completado. */
  cancelar: (token: string, id: string, motivo?: string) =>
    request<SolicitudServicio>(token, `/comprador/solicitudes-servicio/${id}/cancelar`, {
      method: 'PATCH',
      body: JSON.stringify(motivo ? { motivo } : {}),
    }),
};
