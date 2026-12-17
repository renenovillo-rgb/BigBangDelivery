import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CalendarClock, Loader2, MapPin, Phone, RefreshCw, Store, Wrench, X } from 'lucide-react';
import { PLAZO_SERVICIO_LABEL } from '../../types';
import type { EstadoSolicitudServicio, SolicitudServicio } from '../../types';
import { money } from './buyerFormat';
import { solicitudesApi } from './services/solicitudesApi';

const ESTADO: Record<EstadoSolicitudServicio, { label: string; cls: string }> = {
  PENDIENTE: { label: 'Esperando respuesta', cls: 'bg-[#F8EBC2] text-[#6B5410]' },
  ACEPTADA: { label: 'Aceptada', cls: 'bg-[#DCE8D2] text-[#3E5C41]' },
  COMPLETADA: { label: 'Completada', cls: 'bg-[#4F6F52] text-[#F7F3E8]' },
  RECHAZADA: { label: 'No disponible', cls: 'bg-[#F2D9D0] text-[#9A3F2A]' },
  CANCELADA: { label: 'Cancelada', cls: 'bg-[#2F3A2F]/10 text-[#2F3A2F]/70' },
};

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' });

/** Solicitudes de servicio del comprador, en "Mis compras". */
export const MisSolicitudesServicio = ({ token }: { token: string }) => {
  const [lista, setLista] = useState<SolicitudServicio[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [confirmarId, setConfirmarId] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [cancelando, setCancelando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      setLista(await solicitudesApi.listar(token));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar tus solicitudes.');
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    let cancelado = false;
    solicitudesApi
      .listar(token)
      .then((l) => !cancelado && setLista(l))
      .catch((e: unknown) => {
        if (!cancelado) setError(e instanceof Error ? e.message : 'No se pudieron cargar tus solicitudes.');
      });
    return () => {
      cancelado = true;
    };
  }, [token]);

  const cancelar = async (id: string) => {
    setCancelando(true);
    setError(null);
    try {
      const actualizada = await solicitudesApi.cancelar(token, id, motivo.trim() || undefined);
      setLista((prev) => prev?.map((s) => (s.id === id ? actualizada : s)) ?? null);
      setConfirmarId(null);
      setMotivo('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo cancelar la solicitud.');
    } finally {
      setCancelando(false);
    }
  };

  return (
    <div className="mt-5">
      <div className="flex justify-end">
        <button
          type="button"
          disabled={cargando}
          onClick={() => void cargar()}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-bold text-[#2F3A2F] shadow-sm ring-1 ring-black/5 transition hover:bg-[#DCE8D2]/50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 text-[#4F6F52] ${cargando ? 'animate-spin' : ''}`} />
          {cargando ? 'Actualizando...' : 'Actualizar'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl bg-[#F2D9D0] px-4 py-3 text-sm font-medium text-[#9A3F2A]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {lista === null && !error ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-3xl bg-[#FFFFFF] p-10 text-sm text-[#2F3A2F]/60"
          >
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando tus solicitudes…
          </div>
        ) : lista && lista.length > 0 ? (
          lista.map((s) => {
            const estado = ESTADO[s.estado];
            const abierta = s.estado === 'PENDIENTE' || s.estado === 'ACEPTADA';
            const precio = s.precioAcordado ?? s.tarifaReferencial;
            return (
              <article key={s.id} className="rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[#4F6F52]">#{s.numeroSolicitud}</p>
                    <h3 className="mt-1 text-base font-extrabold text-[#2F3A2F]">{s.nombreServicio}</h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[#2F3A2F]/60">
                      <Store className="h-4 w-4" /> {s.tienda?.nombreComercial ?? 'Prestador'} · {fecha(s.fechaCreacion)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="text-lg font-extrabold text-[#2F3A2F]">{money(precio)}</span>
                    <span className="text-[11px] text-[#2F3A2F]/50">
                      {s.precioAcordado !== null ? 'Precio acordado' : 'Tarifa referencial'}
                    </span>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${estado.cls}`}>{estado.label}</span>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5 text-sm text-[#2F3A2F]/70">
                  <p className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-[#86A789]" /> Para: {PLAZO_SERVICIO_LABEL[s.plazo]}
                  </p>
                  {s.direccionServicio && (
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#86A789]" /> {s.direccionServicio}
                    </p>
                  )}
                  <p className="rounded-2xl bg-[#F7F3E8] px-3 py-2 text-[13px]">{s.detalle}</p>
                </div>

                {s.estado === 'ACEPTADA' && (
                  <div className="mt-3 rounded-2xl bg-[#DCE8D2]/60 px-4 py-3 text-sm text-[#3E5C41]">
                    {s.respuestaVendedor ? (
                      <p>
                        <b>Mensaje de la tienda:</b> {s.respuestaVendedor}
                      </p>
                    ) : (
                      <p>La tienda aceptó tu solicitud y te contactará para coordinar.</p>
                    )}
                    {s.tienda?.telefono && (
                      <a href={`tel:${s.tienda.telefono}`} className="mt-1.5 inline-flex items-center gap-1.5 font-bold hover:underline">
                        <Phone className="h-4 w-4" /> {s.tienda.telefono}
                      </a>
                    )}
                  </div>
                )}
                {s.estado === 'RECHAZADA' && s.respuestaVendedor && (
                  <p className="mt-3 rounded-2xl bg-[#F2D9D0]/70 px-4 py-3 text-sm text-[#7A3322]">
                    <b>La tienda no puede atenderla:</b> {s.respuestaVendedor}
                  </p>
                )}
                {s.estado === 'CANCELADA' && (
                  <p className="mt-3 text-sm text-[#2F3A2F]/60">
                    {s.canceladoPor === 'vendedor' ? 'La tienda la canceló' : 'La cancelaste'}
                    {s.motivoCancelacion ? `: ${s.motivoCancelacion}` : '.'}
                  </p>
                )}

                {abierta && (
                  <div className="mt-4 border-t border-[#2F3A2F]/10 pt-3">
                    {confirmarId === s.id ? (
                      <div className="space-y-2.5">
                        <input
                          value={motivo}
                          maxLength={500}
                          onChange={(e) => setMotivo(e.target.value)}
                          placeholder="Motivo (opcional)"
                          aria-label="Motivo de la cancelación"
                          className="w-full rounded-2xl bg-[#F7F3E8] px-4 py-2.5 text-sm outline-none ring-1 ring-black/10 focus:ring-2 focus:ring-[#4F6F52]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={cancelando}
                            onClick={() => setConfirmarId(null)}
                            className="rounded-2xl px-4 py-2 text-sm font-semibold text-[#2F3A2F]/70 hover:bg-[#F7F3E8]"
                          >
                            Volver
                          </button>
                          <button
                            type="button"
                            disabled={cancelando}
                            onClick={() => void cancelar(s.id)}
                            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#9A3F2A] px-4 py-2 text-sm font-bold text-[#FFFFFF] disabled:opacity-60"
                          >
                            {cancelando && <Loader2 className="h-4 w-4 animate-spin" />} Sí, cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmarId(s.id);
                            setMotivo('');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-sm font-semibold text-[#9A3F2A] hover:bg-[#F2D9D0]/50"
                        >
                          <X className="h-4 w-4" /> Cancelar solicitud
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })
        ) : (
          <div className="flex flex-col items-center rounded-3xl bg-[#FFFFFF] p-10 text-center ring-1 ring-black/5">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#DCE8D2] text-[#4F6F52]">
              <Wrench className="h-6 w-6" />
            </span>
            <p className="mt-3 text-base font-extrabold text-[#2F3A2F]">Aún no has solicitado servicios</p>
            <p className="mt-1 text-sm text-[#2F3A2F]/60">
              Encuentra prestadores locales para tu huerta, tu casa o tu negocio.
            </p>
            <Link
              to="/catalogo?tipo=servicios"
              className="mt-5 rounded-2xl bg-[#4F6F52] px-5 py-2.5 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
            >
              Ver servicios
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};
