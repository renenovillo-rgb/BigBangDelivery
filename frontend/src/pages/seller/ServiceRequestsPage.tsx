import { useState } from 'react';
import { CalendarClock, Check, Loader2, Mail, MapPin, Phone, Wrench, X } from 'lucide-react';
import { PLAZO_SERVICIO_LABEL } from '../../types';
import type { EstadoSolicitudServicio, SolicitudServicio } from '../../types';
import { useSeller } from './sellerContext';
import { Button, Card, Chip, EmptyState, Field, Modal, PageHeading, Pill } from '../../components/ui';
import { inputCls, money } from '../../components/utils';
import type { Tone } from '../../components/utils';

const ESTADO: Record<EstadoSolicitudServicio, { label: string; tone: Tone }> = {
  PENDIENTE: { label: 'Nueva', tone: 'amber' },
  ACEPTADA: { label: 'Aceptada', tone: 'blue' },
  COMPLETADA: { label: 'Completada', tone: 'green' },
  RECHAZADA: { label: 'Rechazada', tone: 'red' },
  CANCELADA: { label: 'Cancelada', tone: 'gray' },
};

const MODALIDAD: Record<string, string> = {
  A_DOMICILIO: 'A domicilio',
  PRESENCIAL: 'En tu local',
  VIRTUAL: 'Virtual',
};

const FILTROS: { id: string; label: string; estados: EstadoSolicitudServicio[] }[] = [
  { id: 'nuevas', label: 'Nuevas', estados: ['PENDIENTE'] },
  { id: 'aceptadas', label: 'Aceptadas', estados: ['ACEPTADA'] },
  { id: 'completadas', label: 'Completadas', estados: ['COMPLETADA'] },
  { id: 'cerradas', label: 'Rechazadas y canceladas', estados: ['RECHAZADA', 'CANCELADA'] },
  { id: 'todas', label: 'Todas', estados: ['PENDIENTE', 'ACEPTADA', 'COMPLETADA', 'RECHAZADA', 'CANCELADA'] },
];

const RAZONES_RECHAZO = ['Sin cupos en esas fechas', 'Fuera de mi zona de atención', 'No ofrezco ese trabajo'];

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-EC', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type Accion = 'aceptar' | 'rechazar' | 'cancelar';

/** El prestador responde las solicitudes de sus servicios. */
export const SellerServiceRequestsPage = () => {
  const { serviceRequests, respondServiceRequest, cuenta } = useSeller();
  const [filtro, setFiltro] = useState('nuevas');
  const [abierta, setAbierta] = useState<{ accion: Accion; solicitud: SolicitudServicio } | null>(null);
  const [precio, setPrecio] = useState('');
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);

  const activo = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
  const lista = serviceRequests.filter((s) => activo.estados.includes(s.estado));
  const contar = (estados: EstadoSolicitudServicio[]) =>
    serviceRequests.filter((s) => estados.includes(s.estado)).length;

  const abrir = (accion: Accion, solicitud: SolicitudServicio) => {
    setAbierta({ accion, solicitud });
    setPrecio('');
    setTexto('');
    setError(null);
  };

  const completar = async (s: SolicitudServicio) => {
    setEnviando(s.id);
    await respondServiceRequest(s.id, 'completar');
    setEnviando(null);
  };

  const confirmar = async () => {
    if (!abierta) return;
    const { accion, solicitud } = abierta;
    let precioAcordado: number | undefined;
    if (accion === 'aceptar' && precio.trim()) {
      const valor = Number(precio.replace(',', '.'));
      if (!Number.isFinite(valor) || valor <= 0 || !/^\d+([.,]\d{1,2})?$/.test(precio.trim())) {
        setError('Escribe un precio mayor a 0, con máximo 2 decimales (por ejemplo 18.50).');
        return;
      }
      precioAcordado = valor;
    }
    if (accion !== 'aceptar' && texto.trim().length < 5) {
      setError('Indica un motivo de al menos 5 caracteres: el comprador lo verá.');
      return;
    }
    setEnviando(solicitud.id);
    const ok = await respondServiceRequest(
      solicitud.id,
      accion,
      accion === 'aceptar' ? { precioAcordado, mensaje: texto } : { motivo: texto.trim() },
    );
    setEnviando(null);
    if (ok) setAbierta(null);
  };

  return (
    <div className="space-y-6">
      <PageHeading
        title="Solicitudes de servicio"
        subtitle="Los compradores te piden tus servicios: acepta, propón un precio final o explica por qué no puedes atenderlos."
      />

      <div className="flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Chip key={f.id} active={filtro === f.id} onClick={() => setFiltro(f.id)} count={contar(f.estados)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {lista.length > 0 ? (
        <div className="space-y-4">
          {lista.map((s) => {
            const st = ESTADO[s.estado];
            const ocupado = enviando === s.id;
            return (
              <Card key={s.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#4F6F52]">#{s.numeroSolicitud}</span>
                      <span className="text-xs text-[#2F3A2F]/50">{fecha(s.fechaCreacion)}</span>
                    </div>
                    <h3 className="mt-1 text-base font-extrabold text-[#2F3A2F]">{s.nombreServicio}</h3>
                    <p className="text-sm font-semibold text-[#2F3A2F]/75">{s.nombreCliente}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <span className="text-lg font-extrabold text-[#2F3A2F]">
                      {money(s.precioAcordado ?? s.tarifaReferencial)}
                    </span>
                    <span className="text-[11px] text-[#2F3A2F]/50">
                      {s.precioAcordado !== null ? 'Precio acordado' : 'Tarifa publicada'} · sin IVA
                    </span>
                    <Pill tone={st.tone}>{st.label}</Pill>
                  </div>
                </div>

                <div className="mt-3 grid gap-1.5 text-sm text-[#2F3A2F]/70 sm:grid-cols-2">
                  <p className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-[#86A789]" /> Para: {PLAZO_SERVICIO_LABEL[s.plazo]}
                    {s.modalidad && ` · ${MODALIDAD[s.modalidad] ?? s.modalidad}`}
                  </p>
                  {s.direccionServicio && (
                    <p className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#86A789]" /> {s.direccionServicio}
                    </p>
                  )}
                  <a href={`tel:${s.telefonoCliente}`} className="flex items-center gap-2 font-semibold text-[#4F6F52] hover:underline">
                    <Phone className="h-4 w-4" /> {s.telefonoCliente}
                  </a>
                  <a href={`mailto:${s.emailCliente}`} className="flex items-center gap-2 truncate text-[#4F6F52] hover:underline">
                    <Mail className="h-4 w-4 shrink-0" /> {s.emailCliente}
                  </a>
                </div>
                <p className="mt-3 rounded-2xl bg-[#F7F3E8] px-4 py-3 text-sm text-[#2F3A2F]/80">{s.detalle}</p>

                {s.respuestaVendedor && (
                  <p className="mt-2 text-xs text-[#2F3A2F]/60">
                    <b>{s.estado === 'RECHAZADA' ? 'Motivo del rechazo' : 'Tu mensaje'}:</b> {s.respuestaVendedor}
                  </p>
                )}
                {s.estado === 'CANCELADA' && (
                  <p className="mt-2 text-xs text-[#2F3A2F]/60">
                    {s.canceladoPor === 'comprador' ? 'El comprador la canceló' : 'La cancelaste'}
                    {s.motivoCancelacion ? `: ${s.motivoCancelacion}` : '.'}
                  </p>
                )}

                {(s.estado === 'PENDIENTE' || s.estado === 'ACEPTADA') && (
                  <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-[#2F3A2F]/10 pt-3">
                    {s.estado === 'PENDIENTE' ? (
                      <>
                        <Button variant="danger" size="sm" disabled={ocupado} onClick={() => abrir('rechazar', s)}>
                          Rechazar
                        </Button>
                        <Button size="sm" disabled={ocupado} onClick={() => abrir('aceptar', s)}>
                          <Check className="h-4 w-4" /> Aceptar
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button variant="danger" size="sm" disabled={ocupado} onClick={() => abrir('cancelar', s)}>
                          <X className="h-4 w-4" /> Cancelar
                        </Button>
                        <Button size="sm" disabled={ocupado} onClick={() => void completar(s)}>
                          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          Marcar como completada
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Wrench}
          title={cuenta === 'lista' ? 'No hay solicitudes en esta vista' : 'Aún no recibes solicitudes'}
          text={
            cuenta === 'lista'
              ? 'Cuando un comprador pida uno de tus servicios, aparecerá aquí y te avisaremos en el menú.'
              : 'Las solicitudes llegan cuando tu tienda está configurada y tus servicios están publicados.'
          }
        />
      )}

      {abierta && (
        <Modal
          onClose={() => enviando === null && setAbierta(null)}
          title={
            abierta.accion === 'aceptar'
              ? `Aceptar ${abierta.solicitud.numeroSolicitud}`
              : abierta.accion === 'rechazar'
                ? `Rechazar ${abierta.solicitud.numeroSolicitud}`
                : `Cancelar ${abierta.solicitud.numeroSolicitud}`
          }
          subtitle={
            abierta.accion === 'aceptar'
              ? 'El comprador verá tu respuesta y tu teléfono para coordinar.'
              : 'El comprador verá el motivo que indiques.'
          }
          footer={
            <>
              <Button variant="secondary" disabled={enviando !== null} onClick={() => setAbierta(null)}>
                Volver
              </Button>
              <Button
                variant={abierta.accion === 'aceptar' ? 'primary' : 'danger'}
                disabled={enviando !== null}
                onClick={() => void confirmar()}
              >
                {enviando !== null && <Loader2 className="h-4 w-4 animate-spin" />}
                {abierta.accion === 'aceptar' ? 'Aceptar solicitud' : 'Confirmar'}
              </Button>
            </>
          }
        >
          <div className="space-y-4 pb-2">
            {abierta.accion === 'aceptar' ? (
              <>
                <Field
                  label="Precio final (sin IVA, opcional)"
                  hint={`Si lo dejas vacío, rige tu tarifa publicada de ${money(abierta.solicitud.tarifaReferencial)}.`}
                >
                  <input
                    inputMode="decimal"
                    value={precio}
                    onChange={(e) => {
                      setPrecio(e.target.value);
                      setError(null);
                    }}
                    placeholder={abierta.solicitud.tarifaReferencial.toFixed(2)}
                    className={inputCls}
                  />
                </Field>
                <Field label="Mensaje para el comprador (opcional)">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    placeholder="Ej.: Puedo ir el jueves a las 9h. Te llamo para confirmar."
                    className={`${inputCls} resize-none`}
                  />
                </Field>
              </>
            ) : (
              <>
                {abierta.accion === 'rechazar' && (
                  <div className="flex flex-wrap gap-2">
                    {RAZONES_RECHAZO.map((r) => (
                      <button
                        type="button"
                        key={r}
                        onClick={() => {
                          setTexto(r);
                          setError(null);
                        }}
                        aria-pressed={texto === r}
                        className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${texto === r ? 'bg-[#4F6F52] text-[#F7F3E8]' : 'bg-[#DCE8D2]/60 text-[#3E5C41] hover:bg-[#DCE8D2]'}`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                )}
                <Field label="Motivo">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={texto}
                    onChange={(e) => {
                      setTexto(e.target.value);
                      setError(null);
                    }}
                    placeholder="Explica al comprador por qué no puedes atender esta solicitud…"
                    className={`${inputCls} resize-none`}
                  />
                </Field>
              </>
            )}
            {error && (
              <p role="alert" className="rounded-2xl bg-[#F2D9D0] px-4 py-3 text-sm font-medium text-[#9A3F2A]">
                {error}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
