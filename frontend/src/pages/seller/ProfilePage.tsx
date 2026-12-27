import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  BadgeCheck, BookOpen, Clock, FileText, Globe, Lock, Mail, MapPin, Pencil, Phone, ShieldCheck, Store, UserRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SolicitudActualizacionPerfil } from '../../types';
import { useSeller } from './sellerContext';
import type { ChangeField } from './sellerContext';
import { Button, Card, Field, LinkButton, Modal, PageHeading, Pill, SectionTitle } from '../../components/ui';
import type { Tone } from '../../components/utils';
import { daysUntil, inputCls, money, prettyStamp } from '../../components/utils';
import { isValidEcuadorCedula, isValidEcuadorRuc } from '../utils/ecuadorIdValidator';


const FIELD_LABEL: Record<ChangeField, string> = {
  direccionNegocio: 'Dirección fiscal del negocio',
  telefono: 'Teléfono de contacto',
  identificacionFiscal: 'RUC / Cédula',
  email: 'Correo electrónico',
  nombreComercial: 'Nombre comercial',
};

const REQUEST_STATUS: Record<SolicitudActualizacionPerfil['estado'], { label: string; tone: Tone }> = {
  PENDIENTE: { label: 'Pendiente', tone: 'amber' },
  APROBADA: { label: 'Aprobada', tone: 'green' },
  RECHAZADA: { label: 'Rechazada', tone: 'red' },
};

export const SellerProfilePage = () => {
  const {
    profile,
    plan,
    subscription,
    tieneSuscripcionReal,
    miTienda,
    cuenta,
    products,
    settings,
    storeOpen,
    changeRequests,
    publicProfile,
    profileRequests,
    addChangeRequest,
    addProfileRequest,
  } = useSeller();

  const [modalOpen, setModalOpen] = useState(false);
  const [campo, setCampo] = useState<ChangeField>('direccionNegocio');
  const [nuevoValor, setNuevoValor] = useState('');
  const [justificacion, setJustificacion] = useState('');
  const [error, setError] = useState('');

  const [openRejectId, setOpenRejectId] = useState<string | null>(null);

  // Perfil público (lo que ve el comprador en "Conoce quiénes somos")
  const [pubOpen, setPubOpen] = useState(false);
  const [pub, setPub] = useState({ tagline: '', location: '', about: '', activities: '', justificacion: '' });
  const [pubError, setPubError] = useState('');
  const pendingPublic = profileRequests.find((r) => r.estado === 'PENDIENTE');
  const lastPublic = profileRequests.find((r) => r.estado !== 'PENDIENTE');

  const openPublic = () => {
    if (!publicProfile) return;
    setPub({
      tagline: publicProfile.tagline,
      location: publicProfile.location,
      about: publicProfile.about,
      activities: publicProfile.activities.join('\n'),
      justificacion: '',
    });
    setPubError('');
    setPubOpen(true);
  };

  const submitPublic = (e: FormEvent) => {
    e.preventDefault();
    if (!publicProfile) return;
    const activities = pub.activities.split('\n').map((a) => a.trim()).filter(Boolean);
    if (pub.tagline.trim().length < 5 || pub.about.trim().length < 30 || !pub.location.trim() || !activities.length) {
      setPubError('Completa el lema, la ubicación, la descripción (mínimo 30 caracteres) y al menos una actividad.');
      return;
    }
    const cambios = {
      ...(pub.tagline.trim() !== publicProfile.tagline && { tagline: pub.tagline.trim() }),
      ...(pub.location.trim() !== publicProfile.location && { location: pub.location.trim() }),
      ...(pub.about.trim() !== publicProfile.about && { about: pub.about.trim() }),
      ...(activities.join('|') !== publicProfile.activities.join('|') && { activities }),
    };
    if (!Object.keys(cambios).length) { setPubError('No hay cambios respecto a tu perfil actual.'); return; }
    addProfileRequest(cambios, pub.justificacion || 'Actualización del perfil público.');
    setPubOpen(false);
  };

  const current: Record<ChangeField, string> = {
    direccionNegocio: profile.direccionNegocio,
    telefono: profile.telefono,
    identificacionFiscal: profile.identificacionFiscal,
    email: profile.email,
    nombreComercial: profile.nombreComercial ?? 'No registrado',
  };

  const rows: { label: string; value: string; icon: LucideIcon; mono?: boolean }[] = [
    { label: 'Correo de contacto', value: profile.email, icon: Mail },
    { label: 'Teléfono', value: profile.telefono, icon: Phone },
    { label: 'RUC / Cédula (facturación)', value: profile.identificacionFiscal, icon: FileText, mono: true },
    { label: 'Establecimiento – punto de emisión (SRI)', value: `${profile.establecimiento} – ${profile.puntoEmision}`, icon: ShieldCheck, mono: true },
    { label: 'Dirección fiscal del negocio', value: profile.direccionNegocio, icon: MapPin },
  ];

  const used = products.length;
  const usedPct = Math.min(100, Math.round((used / plan.limiteProductos) * 100));
  const renewIn = daysUntil(subscription.fechaFin);
  const hasPending = changeRequests.some((r) => r.campoAModificar === campo && r.estado === 'PENDIENTE');

  const openModal = () => {
    setCampo('direccionNegocio');
    setNuevoValor('');
    setJustificacion('');
    setError('');
    setModalOpen(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const cleanVal = nuevoValor.trim();
    if (!cleanVal || !justificacion.trim()) { setError('Completa el nuevo valor y la justificación.'); return; }
    if (cleanVal === current[campo]) { setError('El nuevo valor es igual al actual.'); return; }
    if (campo === 'identificacionFiscal' && !isValidEcuadorCedula(cleanVal) && !isValidEcuadorRuc(cleanVal)) {
      setError('Ingresa una Cédula (10 dígitos) o RUC ecuatoriano (13 dígitos) válido según el SRI.');
      return;
    }

    if (justificacion.trim().length < 10) {
      setError('La justificación debe tener al menos 10 caracteres.');
      return;
    }
    addChangeRequest(campo, cleanVal, justificacion);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeading title="Mi perfil" subtitle="Tus datos comerciales, la información fiscal para facturar y tu plan." />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5 sm:p-6">
            <div className="flex items-center gap-4">
              {profile.fotoUrl ? (
                <img src={profile.fotoUrl} alt={profile.nombreCompleto} className="h-16 w-16 shrink-0 rounded-full object-cover ring-4 ring-[#DCE8D2]" />
              ) : (
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#4F6F52] text-2xl font-bold text-[#F7F3E8]">
                  {profile.nombreCompleto.charAt(0).toUpperCase()}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold text-[#2F3A2F]">{profile.nombreCompleto}</p>
                <p className="flex items-center gap-1.5 truncate text-sm text-[#6B7A6B]"><Store className="h-4 w-4 shrink-0" /> {profile.nombreComercial ?? 'Sin nombre comercial'}</p>
                <Pill tone="green" icon={BadgeCheck} className="mt-1.5">Datos verificados</Pill>
              </div>
            </div>

            <div className="mt-5 flex items-start gap-3 rounded-2xl bg-[#F8EBC2]/70 p-3.5 text-xs leading-relaxed text-[#6B5410]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <p>Por seguridad y validez de la facturación electrónica (SRI), estos datos no se editan directamente. Si necesitas corregirlos, envía una solicitud al administrador.</p>
            </div>

            <dl className="mt-3 divide-y divide-[#2F3A2F]/10">
              {rows.map(({ label, value, icon: Icon, mono }) => (
                <div key={label} className="flex items-center gap-3 py-3.5">
                  <Icon className="h-5 w-5 shrink-0 text-[#86A789]" />
                  <div className="min-w-0">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">{label}</dt>
                    <dd className={`text-sm text-[#2F3A2F] ${mono ? 'font-mono' : ''}`}>{value}</dd>
                  </div>
                </div>
              ))}
            </dl>

            <Button className="mt-3 w-full" onClick={openModal}>Solicitar cambio de información</Button>
          </Card>

          {publicProfile && (
            <Card className="p-5 sm:p-6">
              <SectionTitle
                action={<Button size="sm" onClick={openPublic} disabled={!!pendingPublic}><Pencil className="h-4 w-4" /> Editar</Button>}
              >
                Perfil público
              </SectionTitle>
              <p className="-mt-1 mb-4 flex items-center gap-1.5 text-xs text-[#2F3A2F]/55">
                <Globe className="h-3.5 w-3.5" /> Es lo que ve el comprador en “{publicProfile.legend}”. Los cambios los aprueba el administrador.
              </p>
              {pendingPublic && (
                <p className="mb-4 flex items-start gap-2 rounded-2xl bg-[#F8EBC2]/70 p-3.5 text-xs leading-relaxed text-[#6B5410]">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0" /> Tienes una solicitud en revisión desde el {prettyStamp(pendingPublic.fechaCreacion)}. Hasta que se apruebe, los compradores ven tu perfil anterior.
                </p>
              )}
              {!pendingPublic && lastPublic && (
                <p className={`mb-4 rounded-2xl p-3.5 text-xs leading-relaxed ${lastPublic.estado === 'APROBADA' ? 'bg-[#DCE8D2]/70 text-[#3E5C41]' : 'bg-[#F2D9D0]/70 text-[#7A3322]'}`}>
                  <b>{lastPublic.estado === 'APROBADA' ? 'Tu último cambio fue aprobado.' : 'Tu último cambio fue rechazado.'}</b>
                  {lastPublic.respuestaAdmin && <> Administrador: {lastPublic.respuestaAdmin}</>}
                </p>
              )}
              <p className="text-lg font-extrabold leading-tight text-[#2F3A2F]">{publicProfile.name}</p>
              <p className="text-sm font-medium text-[#4F6F52]">{publicProfile.tagline}</p>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#2F3A2F]/60"><MapPin className="h-3.5 w-3.5 text-[#86A789]" /> {publicProfile.location}</p>
              <p className="mt-3 text-sm leading-relaxed text-[#2F3A2F]/75">{publicProfile.about}</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {publicProfile.activities.map((a) => (
                  <li key={a} className="rounded-full bg-[#DCE8D2]/60 px-3 py-1 text-xs font-semibold text-[#3E5C41]">{a}</li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-5 sm:p-6">
  <SectionTitle>Mis solicitudes de cambio</SectionTitle>
  {changeRequests.length ? (
    <ul className="divide-y divide-[#2F3A2F]/10">
      {changeRequests.map((r) => {
        const st = REQUEST_STATUS[r.estado];
        const esRechazada = r.estado === 'RECHAZADA';
        const abierta = openRejectId === r.id;

        return (
          <li key={r.id} className="py-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#2F3A2F]">
                  {FIELD_LABEL[r.campoAModificar]}
                </p>
                <p className="mt-0.5 text-xs text-[#2F3A2F]/60">
                  <span className="line-through">{r.valorActual}</span> →{' '}
                  <b className="text-[#2F3A2F]">{r.nuevoValor}</b>
                </p>
                <p className="mt-0.5 text-xs text-[#2F3A2F]/45">
                  {prettyStamp(r.fechaCreacion)} · {r.justificacion}
                </p>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <Pill tone={st.tone}>{st.label}</Pill>
                {esRechazada && (
                  <button
                    type="button"
                    onClick={() => setOpenRejectId(abierta ? null : r.id)}
                    className="rounded-lg border border-[#7A3322]/25 px-2.5 py-1 text-[11px] font-semibold text-[#7A3322] transition hover:bg-[#7A3322]/10"
                  >
                    {abierta ? 'Ocultar detalles' : 'Ver detalles'}
                  </button>
                )}
              </div>
            </div>

            {esRechazada && abierta && (
              <div className="mt-2.5 rounded-2xl border border-[#7A3322]/20 bg-[#FBEAE5]/60 p-3 text-xs text-[#7A3322]">
                <p className="font-bold">Motivo del rechazo (Administrador)</p>
                <p className="mt-0.5 text-[#2F3A2F]/80">
                  {r.respuestaAdmin?.trim() || 'El administrador no dejó un comentario adicional.'}
                </p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="text-sm text-[#2F3A2F]/55">Aún no has enviado solicitudes.</p>
  )}
</Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <SectionTitle>Mi tienda</SectionTitle>
            <div className="space-y-3 text-sm">
              <p className="flex items-center justify-between gap-3">
                <span className="text-[#2F3A2F]/60">Estado</span>
                <Pill tone={storeOpen ? 'green' : 'red'}>{storeOpen ? 'Abierta' : 'Cerrada'}</Pill>
              </p>
              <p className="flex items-center justify-between gap-3">
                <span className="text-[#2F3A2F]/60">Aprobación</span>
                {cuenta === 'lista' && miTienda ? (
                  miTienda.estado === 'aprobado' ? (
                    <Pill tone="green" icon={BadgeCheck}>Aprobada</Pill>
                  ) : miTienda.estado === 'suspendido' ? (
                    <Pill tone="red">Suspendida</Pill>
                  ) : (
                    <Pill tone="amber" icon={Clock}>En revisión</Pill>
                  )
                ) : (
                  <Pill tone="green" icon={BadgeCheck}>Aprobada</Pill>
                )}
              </p>
              <p className="flex items-start gap-2 text-[#2F3A2F]/70"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#86A789]" /> {settings.horarioAtencion}</p>
            </div>
            <LinkButton to="/vendedor/ajustes" className="mt-4 w-full">Cambiar horario y estado</LinkButton>
          </Card>

          <Card className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#2F3A2F] sm:text-lg">
                Plan {plan.nombre}
              </h2>
              {tieneSuscripcionReal ? (
                <Pill tone={subscription.estado === 'activa' ? 'green' : 'red'}>
                  {subscription.estado === 'activa' ? 'Activo' : 'Vencido'}
                </Pill>
              ) : (
                <Pill tone="amber">Por activar</Pill>
              )}
            </div>
            <p className="mt-1 text-2xl font-extrabold text-[#4F6F52]">
              {money(plan.precioMensual)}
              <span className="text-xs font-medium text-[#2F3A2F]/45"> / mes</span>
            </p>
            <p className="mt-3 flex justify-between text-sm text-[#2F3A2F]/70">
              <span>Publicaciones</span>
              <span className="font-bold text-[#2F3A2F]">
                {used} de {plan.limiteProductos}
              </span>
            </p>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[#2F3A2F]/10">
              <div
                className={`h-full rounded-full ${usedPct >= 90 ? 'bg-[#B4533C]' : 'bg-[#4F6F52]'}`}
                style={{ width: `${usedPct}%` }}
              />
            </div>
            <ul className="mt-3 space-y-1 text-xs text-[#2F3A2F]/60">
              <li>Comisión del {plan.comisionPorcentaje}% por venta.</li>
              {tieneSuscripcionReal ? (
                <li>
                  Vigente hasta el {subscription.fechaFin} ({renewIn} día{renewIn === 1 ? '' : 's'}).
                </li>
              ) : (
                <li>Se activará por {plan.duracionDias} días cuando el administrador apruebe tu tienda.</li>
              )}
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#DCE8D2] text-[#4F6F52]"><BookOpen className="h-5 w-5" /></span>
            <h2 className="mt-3 text-base font-extrabold text-[#2F3A2F]">Historias de productos</h2>
            <p className="mt-1 text-sm leading-relaxed text-[#2F3A2F]/60">
              Destaca el origen y el proceso de tus productos. El administrador las revisa y las publica en la portada.
            </p>
            <LinkButton to="/vendedor/historias" variant="primary" className="mt-4 w-full"><UserRound className="h-4 w-4" /> Ir a mis historias</LinkButton>
          </Card>
        </div>
      </div>

      {pubOpen && publicProfile && (
        <Modal
          wide
          onClose={() => setPubOpen(false)}
          title="Editar perfil público"
          subtitle="El administrador revisará los cambios antes de mostrarlos a los compradores."
          footer={(
            <>
              <Button variant="secondary" onClick={() => setPubOpen(false)}>Cancelar</Button>
              <Button type="submit" form="public-form">Enviar para aprobación</Button>
            </>
          )}
        >
          <form id="public-form" noValidate onSubmit={submitPublic} className="space-y-4 pb-3">
            <Field label="Lema o frase corta">
              <input value={pub.tagline} onChange={(e) => { setPub({ ...pub, tagline: e.target.value }); setPubError(''); }} className={inputCls} />
            </Field>
            <Field label="Ubicación" icon={MapPin}>
              <input value={pub.location} onChange={(e) => { setPub({ ...pub, location: e.target.value }); setPubError(''); }} className={inputCls} />
            </Field>
            <Field label="Quiénes somos">
              <textarea rows={4} value={pub.about} onChange={(e) => { setPub({ ...pub, about: e.target.value }); setPubError(''); }} className={`${inputCls} resize-none`} />
            </Field>
            <Field label="A qué nos dedicamos" hint="Una actividad por línea.">
              <textarea rows={4} value={pub.activities} onChange={(e) => { setPub({ ...pub, activities: e.target.value }); setPubError(''); }} className={`${inputCls} resize-none`} />
            </Field>
            <Field label="Motivo del cambio (opcional)" error={pubError || undefined}>
              <input value={pub.justificacion} onChange={(e) => setPub({ ...pub, justificacion: e.target.value })} placeholder="Ej: nuevo servicio, cambio de ubicación…" className={inputCls} />
            </Field>
          </form>
        </Modal>
      )}

      {modalOpen && (
        <Modal
          onClose={() => setModalOpen(false)}
          title="Solicitar cambio de datos"
          subtitle="El administrador revisará y autorizará el cambio."
          footer={(
            <>
              <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancelar</Button>
              <Button type="submit" form="change-form" disabled={hasPending}>Enviar solicitud</Button>
            </>
          )}
        >
          <form id="change-form" noValidate onSubmit={submit} className="space-y-4 pb-3">
            <Field label="Dato a modificar">
              <select value={campo} onChange={(e) => { setCampo(e.target.value as ChangeField); setError(''); }} className={inputCls}>
                {(Object.keys(FIELD_LABEL) as ChangeField[]).map((k) => <option key={k} value={k}>{FIELD_LABEL[k]}</option>)}
              </select>
            </Field>
            <Field label="Valor actual">
              <input value={current[campo]} readOnly className={`${inputCls} cursor-not-allowed text-[#2F3A2F]/55`} />
            </Field>
            <Field
              label="Nuevo valor"
              hint={campo === 'identificacionFiscal' ? 'Debe ser una Cédula (10 dígitos) o RUC (13 dígitos) ecuatoriano válido.' : undefined}
            >
              <input
                value={nuevoValor}
                onChange={(e) => { setNuevoValor(e.target.value); setError(''); }}
                placeholder={campo === 'identificacionFiscal' ? 'Ej: 0102030405001' : 'Escribe el dato correcto'}
                className={inputCls}
              />
            </Field>
            <Field label="Justificación" error={error || undefined}>
              <textarea rows={3} value={justificacion} onChange={(e) => { setJustificacion(e.target.value); setError(''); }} placeholder="Ej: cambio de domicilio fiscal o renovación de número telefónico…" className={`${inputCls} resize-none`} />
            </Field>
            {hasPending && <p className="rounded-2xl bg-[#F8EBC2]/70 p-3 text-xs text-[#6B5410]">Ya tienes una solicitud pendiente para este dato. Espera la respuesta del administrador.</p>}
          </form>
        </Modal>
      )}
    </div>
  );
};