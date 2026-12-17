import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, BadgeCheck, CheckCircle2, Loader2, LogIn, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { guardarRegreso } from '../../services/regresoLogin';
import { PLAZO_SERVICIO_LABEL } from '../../types';
import type { PlazoServicio, SolicitudServicio } from '../../types';
import type { Service } from './catalog';
import { money } from './buyerFormat';
import { PrimaryButton } from './buyerUi';
import { solicitudesApi } from './services/solicitudesApi';

const PLAZOS: PlazoServicio[] = ['HOY', 'MANANA', 'ESTA_SEMANA'];
const MIN_DETALLE = 10;

const inputCls =
  'w-full rounded-2xl bg-[#FFFFFF] px-4 py-3 text-sm text-[#2F3A2F] outline-none ring-1 ring-black/10 placeholder:text-[#2F3A2F]/35 focus:ring-2 focus:ring-[#4F6F52]';

/** El comprador pide un servicio al prestador; el precio final se acuerda entre ambos. */
export const ServiceRequestModal = ({
  service,
  onClose,
}: {
  service: Service;
  onClose: () => void;
}) => {
  const navigate = useNavigate();
  const { token, usuario, logout } = useAuth();
  const esComprador = Boolean(token && usuario?.rol === 'comprador');
  const aDomicilio = service.modality === 'A_DOMICILIO';

  const [plazo, setPlazo] = useState<PlazoServicio>('HOY');
  const [detalle, setDetalle] = useState('');
  const [telefono, setTelefono] = useState(() => usuario?.telefono ?? '');
  const [direccion, setDireccion] = useState(() => usuario?.direccionPrincipal ?? '');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviada, setEnviada] = useState<SolicitudServicio | null>(null);
  const Icon = service.icon;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !enviando) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, enviando]);

  /** Vuelve a esta ficha, con el formulario abierto, después de iniciar sesión. */
  const irAlLogin = () => {
    guardarRegreso(`/servicio/${service.id}?solicitar=1`);
    if (token) logout(); // sesión de vendedor o admin: se cambia a una cuenta de comprador
    navigate('/login');
  };

  const validar = (): string | null => {
    if (detalle.trim().length < MIN_DETALLE) {
      return `Cuéntale al prestador qué necesitas (mínimo ${MIN_DETALLE} caracteres).`;
    }
    if (!/^\+?\d{7,15}$/.test(telefono.replace(/[\s-]/g, ''))) {
      return 'Ingresa un teléfono válido (entre 7 y 15 dígitos) para que te contacten.';
    }
    if (aDomicilio && direccion.trim().length < 5) {
      return 'Este servicio es a domicilio: indica la dirección donde lo necesitas.';
    }
    return null;
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || enviando) return;
    const problema = validar();
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      const creada = await solicitudesApi.crear(token, {
        servicioId: service.id,
        plazo,
        detalle: detalle.trim(),
        telefono: telefono.replace(/[\s-]/g, ''),
        ...(aDomicilio ? { direccion: direccion.trim() } : {}),
      });
      setEnviada(creada);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar tu solicitud. Inténtalo de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Solicitar ${service.title}`}
      onClick={() => !enviando && onClose()}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#2F3A2F]/55 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] bg-[#F7F3E8] p-5 shadow-2xl sm:rounded-[2rem] sm:p-8"
      >
        {enviada ? (
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#4F6F52]">
              <CheckCircle2 className="h-9 w-9 text-[#F7F3E8]" />
            </div>
            <span className="mt-4 rounded-full bg-[#DCE8D2] px-3 py-1 font-mono text-xs font-bold text-[#3E5C41]">
              #{enviada.numeroSolicitud}
            </span>
            <h2 className="mt-3 text-2xl font-extrabold text-[#2F3A2F]">Solicitud enviada</h2>
            <p className="mt-2 text-sm text-[#2F3A2F]/65">
              {enviada.tienda?.nombreComercial ?? service.provider} revisará tu solicitud y te
              contactará al {enviada.telefonoCliente} para confirmar el horario y el precio final.
            </p>
            <PrimaryButton className="mt-6" onClick={() => navigate('/mis-compras?vista=servicios')}>
              Ver mis solicitudes <ArrowRight className="h-5 w-5" />
            </PrimaryButton>
            <button
              type="button"
              onClick={onClose}
              className="mt-3 text-sm font-semibold text-[#4F6F52] hover:underline"
            >
              Seguir explorando
            </button>
          </div>
        ) : (
          <form onSubmit={enviar} noValidate>
            <div className="flex items-start gap-4">
              <div
                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${service.tone}`}
              >
                <Icon className={`h-8 w-8 ${service.iconColor}`} strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold leading-snug text-[#2F3A2F]">{service.title}</h2>
                <p className="text-sm font-medium text-[#4F6F52]">{service.provider}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-[#2F3A2F]/60">
                  <BadgeCheck className="h-4 w-4 text-[#4F6F52]" /> Aprobado por la administración
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={enviando}
                aria-label="Cerrar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#FFFFFF] px-4 py-3 text-sm ring-1 ring-black/5">
              <span className="text-[#2F3A2F]/60">Tarifa referencial</span>
              <span className="font-extrabold text-[#4F6F52]">
                {money(service.price)} / {service.unit}
              </span>
            </div>

            {!esComprador ? (
              <div className="mt-5 rounded-2xl bg-[#FFFFFF] p-4 text-sm text-[#2F3A2F]/75 ring-1 ring-black/5">
                {token
                  ? 'Para solicitar servicios necesitas una cuenta de comprador. Cierra esta sesión e ingresa con tu cuenta de comprador.'
                  : 'Inicia sesión con tu cuenta de comprador para enviar la solicitud. Volverás a esta página para terminarla.'}
                <PrimaryButton className="mt-4" onClick={irAlLogin}>
                  <LogIn className="h-5 w-5" />
                  {token ? 'Cambiar de cuenta' : 'Iniciar sesión para solicitar'}
                </PrimaryButton>
              </div>
            ) : (
              <>
                <h3 className="mb-2.5 mt-5 text-sm font-bold text-[#2F3A2F]">¿Cuándo lo necesitas?</h3>
                <div className="grid grid-cols-3 gap-2.5">
                  {PLAZOS.map((p) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => setPlazo(p)}
                      aria-pressed={plazo === p}
                      className={`rounded-2xl px-3 py-2.5 text-sm font-semibold transition ${
                        plazo === p
                          ? 'bg-[#4F6F52] text-[#F7F3E8] shadow-md'
                          : 'bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/10 hover:ring-[#4F6F52]/50'
                      }`}
                    >
                      {PLAZO_SERVICIO_LABEL[p]}
                    </button>
                  ))}
                </div>

                <label htmlFor="solicitud-detalle" className="mb-2.5 mt-5 block text-sm font-bold text-[#2F3A2F]">
                  ¿Qué necesitas?
                </label>
                <textarea
                  id="solicitud-detalle"
                  rows={3}
                  maxLength={1000}
                  value={detalle}
                  onChange={(e) => {
                    setDetalle(e.target.value);
                    setError(null);
                  }}
                  placeholder="Describe el trabajo: tamaño, cantidad, cualquier detalle que ayude al prestador…"
                  className={`${inputCls} resize-none p-4`}
                />

                <div className={`mt-4 grid gap-3 ${aDomicilio ? 'sm:grid-cols-2' : ''}`}>
                  <div>
                    <label htmlFor="solicitud-telefono" className="mb-1.5 block text-sm font-bold text-[#2F3A2F]">
                      Teléfono de contacto
                    </label>
                    <input
                      id="solicitud-telefono"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={telefono}
                      onChange={(e) => {
                        setTelefono(e.target.value);
                        setError(null);
                      }}
                      placeholder="099 123 4567"
                      className={inputCls}
                    />
                  </div>
                  {aDomicilio && (
                    <div>
                      <label htmlFor="solicitud-direccion" className="mb-1.5 block text-sm font-bold text-[#2F3A2F]">
                        Dirección del servicio
                      </label>
                      <input
                        id="solicitud-direccion"
                        autoComplete="street-address"
                        maxLength={300}
                        value={direccion}
                        onChange={(e) => {
                          setDireccion(e.target.value);
                          setError(null);
                        }}
                        placeholder="Calle, número y referencia"
                        className={inputCls}
                      />
                    </div>
                  )}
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

                <PrimaryButton type="submit" className="mt-5" disabled={enviando}>
                  {enviando ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" /> Enviando…
                    </>
                  ) : (
                    <>
                      Enviar solicitud <ArrowRight className="h-5 w-5" />
                    </>
                  )}
                </PrimaryButton>
                <p className="mt-3 text-center text-xs text-[#2F3A2F]/55">
                  No se cobra nada ahora: el precio final lo acuerdas con el prestador.
                </p>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
