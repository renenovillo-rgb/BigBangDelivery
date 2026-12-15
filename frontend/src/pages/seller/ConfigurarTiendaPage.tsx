import { useState } from 'react';
import type { FormEvent } from 'react';
import { Clock, FileText, Mail, MapPin, Phone, Store } from 'lucide-react';
import { useSeller } from './sellerContext';
import { Button, Card, Field, PageHeading, Switch } from '../../components/ui';
import { inputCls } from '../../components/utils';
import { isValidEcuadorCedula, isValidEcuadorRuc } from '../utils/ecuadorIdValidator';

interface Errores {
  nombreComercial?: string;
  identificacionFiscal?: string;
  direccionNegocio?: string;
  categoriaPrincipalId?: string;
  descripcion?: string;
  telefono?: string;
  emailContacto?: string;
}

/**
 * Primer paso de un vendedor recién registrado: datos del negocio.
 * Crea el perfil fiscal y la tienda, que queda pendiente de aprobación del administrador.
 */
export const ConfigurarTiendaPage = () => {
  const { categoriasApi, configurarTienda } = useSeller();
  const [form, setForm] = useState({
    nombreComercial: '',
    identificacionFiscal: '',
    direccionNegocio: '',
    categoriaPrincipalId: '',
    descripcion: '',
    telefono: '',
    emailContacto: '',
    horarioAtencion: '',
    obligadoContabilidad: false,
    contribuyenteRimpe: false,
  });
  const [errores, setErrores] = useState<Errores>({});
  const [enviando, setEnviando] = useState(false);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrores((e) => ({ ...e, [k]: undefined }));
  };

  const validar = (): Errores => {
    const e: Errores = {};
    const id = form.identificacionFiscal.trim();
    if (form.nombreComercial.trim().length < 2) e.nombreComercial = 'Escribe el nombre de tu negocio.';
    if (!(id.length === 10 ? isValidEcuadorCedula(id) : id.length === 13 && isValidEcuadorRuc(id))) {
      e.identificacionFiscal = 'Ingresa un RUC (13 dígitos) o cédula (10 dígitos) válido.';
    }
    if (form.direccionNegocio.trim().length < 5) e.direccionNegocio = 'Escribe la dirección de tu local o punto de despacho.';
    if (!form.categoriaPrincipalId) e.categoriaPrincipalId = 'Elige a qué se dedica tu negocio.';
    if (form.descripcion.trim().length < 10) e.descripcion = 'Cuéntales a los compradores qué ofreces (mínimo 10 caracteres).';
    if (form.telefono.trim() && !/^\+?\d{7,15}$/.test(form.telefono.trim())) e.telefono = 'Entre 7 y 15 dígitos, sin espacios.';
    if (form.emailContacto.trim() && !/^\S+@\S+\.\S+$/.test(form.emailContacto.trim())) e.emailContacto = 'Correo no válido.';
    return e;
  };

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validar();
    setErrores(e);
    if (Object.keys(e).length) return;

    setEnviando(true);
    const opcional = (v: string) => v.trim() || undefined;
    await configurarTienda({
      nombreComercial: form.nombreComercial.trim(),
      identificacionFiscal: form.identificacionFiscal.trim(),
      direccionNegocio: form.direccionNegocio.trim(),
      categoriaPrincipalId: form.categoriaPrincipalId,
      descripcion: form.descripcion.trim(),
      telefono: opcional(form.telefono),
      emailContacto: opcional(form.emailContacto),
      horarioAtencion: opcional(form.horarioAtencion),
      obligadoContabilidad: form.obligadoContabilidad,
      contribuyenteRimpe: form.contribuyenteRimpe,
    });
    setEnviando(false);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeading
        title="Configura tu tienda"
        subtitle="Antes de publicar productos, cuéntanos sobre tu negocio. La administración revisará tus datos y aprobará tu tienda; mientras tanto podrás preparar tus productos."
      />

      <form onSubmit={enviar} noValidate className="space-y-5">
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-[#2F3A2F]">Tu negocio</h2>
          <Field label="Nombre comercial" icon={Store} error={errores.nombreComercial}>
            <input value={form.nombreComercial} onChange={(e) => set('nombreComercial', e.target.value)} maxLength={150} placeholder="Ej: Huerta Doña Rosa" className={inputCls} />
          </Field>
          <Field label="¿A qué se dedica?" error={errores.categoriaPrincipalId}>
            <select value={form.categoriaPrincipalId} onChange={(e) => set('categoriaPrincipalId', e.target.value)} className={inputCls}>
              <option value="">Elige una categoría</option>
              {categoriasApi.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </Field>
          <Field label="Descripción" icon={FileText} error={errores.descripcion} hint="Es lo primero que verán los compradores en tu tienda.">
            <textarea value={form.descripcion} onChange={(e) => set('descripcion', e.target.value)} maxLength={1000} rows={3} placeholder="Ej: Hortalizas orgánicas cultivadas en Paute, cosechadas el mismo día." className={`${inputCls} resize-none`} />
          </Field>
          <Field label="Dirección del local o punto de despacho" icon={MapPin} error={errores.direccionNegocio}>
            <input value={form.direccionNegocio} onChange={(e) => set('direccionNegocio', e.target.value)} maxLength={300} placeholder="Calle principal, número y referencia" className={inputCls} />
          </Field>
          <Field label="Horario de atención (opcional)" icon={Clock}>
            <input value={form.horarioAtencion} onChange={(e) => set('horarioAtencion', e.target.value)} maxLength={120} placeholder="Ej: Lun a Sáb, 8:00 a 17:00" className={inputCls} />
          </Field>
        </Card>

        <Card className="space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="text-sm font-bold text-[#2F3A2F]">Datos para facturar</h2>
            <p className="mt-1 text-xs text-[#6B7A6B]">Se usan en las facturas electrónicas del SRI. Después solo podrás cambiarlos con una solicitud a la administración.</p>
          </div>
          <Field label="RUC o cédula" error={errores.identificacionFiscal} hint="RUC de 13 dígitos o cédula de 10 dígitos.">
            <input value={form.identificacionFiscal} onChange={(e) => set('identificacionFiscal', e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={13} placeholder="1790012345001" className={inputCls} />
          </Field>
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F7F3E8] px-4 py-3">
            <span className="text-sm text-[#2F3A2F]">Obligado a llevar contabilidad</span>
            <Switch checked={form.obligadoContabilidad} onChange={(v) => set('obligadoContabilidad', v)} label="Obligado a llevar contabilidad" />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-[#F7F3E8] px-4 py-3">
            <span className="text-sm text-[#2F3A2F]">Contribuyente del régimen RIMPE</span>
            <Switch checked={form.contribuyenteRimpe} onChange={(v) => set('contribuyenteRimpe', v)} label="Contribuyente del régimen RIMPE" />
          </div>
        </Card>

        <Card className="space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="text-sm font-bold text-[#2F3A2F]">Contacto de la tienda (opcional)</h2>
            <p className="mt-1 text-xs text-[#6B7A6B]">Si los dejas vacíos, usamos el teléfono y el correo de tu cuenta.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Teléfono" icon={Phone} error={errores.telefono}>
              <input value={form.telefono} onChange={(e) => set('telefono', e.target.value)} inputMode="tel" maxLength={16} placeholder="0991234567" className={inputCls} />
            </Field>
            <Field label="Correo comercial" icon={Mail} error={errores.emailContacto}>
              <input value={form.emailContacto} onChange={(e) => set('emailContacto', e.target.value)} type="email" maxLength={100} placeholder="ventas@mitienda.ec" className={inputCls} />
            </Field>
          </div>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar a revisión'}
          </Button>
        </div>
      </form>
    </div>
  );
};
