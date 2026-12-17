import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  FileText,
  Info,
  Leaf,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShoppingBag,
  Store,
  User,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasPendingCheckout } from '../../context/cartStorage';
import { tomarRegreso } from '../../services/regresoLogin';
import type { RolRegistro } from '../../services/auth.service';
import type { RolUsuario } from '../../types';

type AuthMode = 'login' | 'register';

const redirectByRole = (rol: RolUsuario): string => {
  switch (rol) {
    case 'administrador':
      return '/admin/dashboard';
    case 'vendedor':
      return '/vendedor/resumen';
    default:
      return hasPendingCheckout() ? '/checkout' : tomarRegreso() ?? '/catalogo';
  }
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const inputBoxCls =
  'flex items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 ring-[#D9E7D6] transition focus-within:ring-2 focus-within:ring-[#4A6B4E]';

const inputCls =
  'w-full min-w-0 bg-transparent text-sm text-[#2F3A2F] outline-none placeholder:text-[#2F3A2F]/40';

const labelCls = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#4A6B4E]/80';

export const LoginPage = () => {
  const { login, registrar } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const mode: AuthMode = searchParams.get('modo') === 'registro' ? 'register' : 'login';
  const rol: RolRegistro = searchParams.get('rol') === 'vendedor' ? 'vendedor' : 'comprador';
  const pendingCheckout = hasPendingCheckout();

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [numeroCedula, setNumeroCedula] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccionPrincipal, setDireccionPrincipal] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [aceptaPrivacidad, setAceptaPrivacidad] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (nextMode: AuthMode) => {
    setError('');
    setShowPassword(false);
    const next = new URLSearchParams(searchParams);
    if (nextMode === 'register') {
      next.set('modo', 'registro');
    } else {
      next.delete('modo');
      next.delete('rol');
    }
    setSearchParams(next, { replace: true });
  };

  const selectRol = (nextRol: RolRegistro) => {
    setError('');
    const next = new URLSearchParams(searchParams);
    next.set('modo', 'registro');
    if (nextRol === 'vendedor') {
      next.set('rol', 'vendedor');
    } else {
      next.delete('rol');
    }
    setSearchParams(next, { replace: true });
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = loginEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }
    if (loginPassword.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await login(cleanEmail, loginPassword);
      navigate(redirectByRole(data.usuario.rol), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanId = numeroCedula.trim();
    const cleanNombres = nombres.trim();
    const cleanApellidos = apellidos.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanTelefono = telefono.trim();
    const cleanDireccion = direccionPrincipal.trim();

    if (!cleanNombres || !cleanApellidos) {
      setError('Ingresa tus nombres y apellidos.');
      return;
    }

    if (rol === 'comprador' && !/^\d{10}$/.test(cleanId)) {
      setError('La cédula ecuatoriana debe contener exactamente 10 dígitos numéricos.');
      return;
    }

    if (rol === 'vendedor' && !/^(\d{10}|\d{13})$/.test(cleanId)) {
      setError('Ingresa una cédula (10 dígitos) o RUC ecuatoriano (13 dígitos) válido.');
      return;
    }

    if (!EMAIL_REGEX.test(cleanEmail)) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    if (!cleanTelefono) {
      setError('El número de teléfono es obligatorio.');
      return;
    }

    if (rol === 'vendedor' && !cleanDireccion) {
      setError('La dirección del local o punto de despacho es obligatoria para cuentas de vendedor.');
      return;
    }

    if (regPassword.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (regPassword.length > 72) {
      setError('La contraseña no puede superar los 72 caracteres.');
      return;
    }

    if (!aceptaPrivacidad) {
      setError('Debes aceptar la Política de Privacidad y Protección de Datos Personales (LOPDP).');
      return;
    }

    setSubmitting(true);
    try {
      const data = await registrar({
        numeroCedula: cleanId,
        nombres: cleanNombres,
        apellidos: cleanApellidos,
        email: cleanEmail,
        telefono: cleanTelefono,
        password: regPassword,
        rol,
        ...(cleanDireccion ? { direccionPrincipal: cleanDireccion } : {}),
        aceptaPrivacidad: true,
      });
      navigate(redirectByRole(data.usuario.rol), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el registro.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSeller = rol === 'vendedor';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5EC] px-4 py-10 text-[#2F3A2F]">
      {/* Branding */}
      <div className="mb-6 flex flex-col items-center text-center">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D9E7D6] text-[#4A6B4E] shadow-sm">
            <Leaf className="h-6 w-6" />
          </span>
          <div className="text-left leading-none">
            <span className="block text-2xl font-black lowercase tracking-tight text-[#2F3A2F]">
              big<span className="text-[#4A6B4E]">ban</span>
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#6B7A6B]">
              Plataforma Comunitaria
            </span>
          </div>
        </Link>
      </div>

      {/* Tarjeta principal */}
      <div
        className={`w-full rounded-3xl border border-[#D9E7D6] bg-[#FFFFFF] p-6 shadow-sm sm:p-8 ${
          mode === 'register' ? 'max-w-xl' : 'max-w-md'
        }`}
      >
        <div className="mb-6">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#2F3A2F]">
            {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta en BigBan'}
          </h1>
          <p className="mt-1 text-sm text-[#2F3A2F]/60">
            {mode === 'login'
              ? 'Accede a tu cuenta comunitaria para comprar, vender o administrar.'
              : 'Únete a la red de economía popular y solidaria de tu comunidad.'}
          </p>
        </div>

        {pendingCheckout && (
          <div
            role="status"
            className="mb-5 flex items-start gap-2.5 rounded-2xl bg-[#D9E7D6]/80 px-4 py-3 text-xs leading-relaxed text-[#2F4A32]"
          >
            <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-[#4A6B4E]" />
            <span>
              Tu carrito está guardado. Inicia sesión o crea una cuenta de comprador para retomar
              tu pago automáticamente.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-2xl bg-[#F2D9D0] px-4 py-3 text-sm font-medium text-[#7A3322]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={(e) => void handleLoginSubmit(e)} noValidate className="space-y-4">
            <label className="block">
              <span className={labelCls}>Correo electrónico</span>
              <div className={inputBoxCls}>
                <Mail className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                <input
                  type="email"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => {
                    setLoginEmail(e.target.value);
                    setError('');
                  }}
                  placeholder="tu@correo.com"
                  className={inputCls}
                  required
                />
              </div>
            </label>

            <label className="block">
              <span className={labelCls}>Contraseña</span>
              <div className={inputBoxCls}>
                <Lock className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => {
                    setLoginPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="••••••••"
                  className={inputCls}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="text-[#6B7A6B] transition hover:text-[#4A6B4E]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#4A6B4E] px-5 py-3.5 text-sm font-bold text-[#F7F5EC] shadow-md shadow-[#4A6B4E]/20 transition hover:bg-[#3B573E] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Ingresando…' : 'Iniciar sesión'}
            </button>

            <div className="pt-3 text-center text-sm text-[#2F3A2F]/70">
              ¿Aún no tienes cuenta en BigBan?{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="font-bold text-[#4A6B4E] hover:underline"
              >
                Regístrate aquí
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleRegisterSubmit(e)} noValidate className="space-y-4">
            {/* Selector destacado Comprador / Vendedor */}
            <div className="rounded-2xl border border-[#D9E7D6] bg-[#F7F5EC] p-4">
              <p className="text-xs font-bold text-[#2F3A2F]">
                ¿Quieres empezar a vender tus productos o servicios en la plataforma?
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => selectRol('comprador')}
                  aria-pressed={!isSeller}
                  className={`flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition ${
                    !isSeller
                      ? 'bg-[#4A6B4E] text-[#F7F5EC] shadow-sm'
                      : 'bg-[#FFFFFF] text-[#2F3A2F]/75 ring-1 ring-[#D9E7D6] hover:bg-[#D9E7D6]/40'
                  }`}
                >
                  <ShoppingBag className="h-4 w-4" />
                  Quiero comprar
                </button>
                <button
                  type="button"
                  onClick={() => selectRol('vendedor')}
                  aria-pressed={isSeller}
                  className={`flex items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition ${
                    isSeller
                      ? 'bg-[#4A6B4E] text-[#F7F5EC] shadow-sm'
                      : 'bg-[#FFFFFF] text-[#2F3A2F]/75 ring-1 ring-[#D9E7D6] hover:bg-[#D9E7D6]/40'
                  }`}
                >
                  <Store className="h-4 w-4" />
                  Quiero vender en BigBan
                </button>
              </div>
            </div>

            {isSeller && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#D9E7D6]/75 px-4 py-3 text-xs leading-relaxed text-[#2F4A32]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4A6B4E]" />
                <span>
                  Tu cuenta se registrará con perfil de vendedor. Al ingresar podrás configurar tu
                  tienda para la revisión del administrador.
                </span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelCls}>
                  {isSeller ? 'Nombres del responsable' : 'Nombres'}
                </span>
                <div className={inputBoxCls}>
                  <User className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                  <input
                    type="text"
                    autoComplete="given-name"
                    value={nombres}
                    onChange={(e) => {
                      setNombres(e.target.value);
                      setError('');
                    }}
                    placeholder="Ej: María Elena"
                    className={inputCls}
                    required
                  />
                </div>
              </label>

              <label className="block">
                <span className={labelCls}>
                  {isSeller ? 'Apellidos del responsable' : 'Apellidos'}
                </span>
                <div className={inputBoxCls}>
                  <User className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                  <input
                    type="text"
                    autoComplete="family-name"
                    value={apellidos}
                    onChange={(e) => {
                      setApellidos(e.target.value);
                      setError('');
                    }}
                    placeholder="Ej: Pérez Gómez"
                    className={inputCls}
                    required
                  />
                </div>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelCls}>
                  {isSeller ? 'RUC o Cédula del titular' : 'Cédula ecuatoriana'}
                </span>
                <div className={inputBoxCls}>
                  <FileText className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={isSeller ? 13 : 10}
                    value={numeroCedula}
                    onChange={(e) => {
                      setNumeroCedula(e.target.value.replace(/\D/g, ''));
                      setError('');
                    }}
                    placeholder={isSeller ? '10 o 13 dígitos' : '10 dígitos'}
                    className={`${inputCls} font-mono`}
                    required
                  />
                </div>
              </label>

              <label className="block">
                <span className={labelCls}>
                  {isSeller ? 'Teléfono de contacto' : 'Teléfono'}
                </span>
                <div className={inputBoxCls}>
                  <Phone className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={telefono}
                    onChange={(e) => {
                      setTelefono(e.target.value);
                      setError('');
                    }}
                    placeholder="Ej: 0991234567"
                    className={inputCls}
                    required
                  />
                </div>
              </label>
            </div>

            <label className="block">
              <span className={labelCls}>
                {isSeller ? 'Correo electrónico comercial' : 'Correo electrónico'}
              </span>
              <div className={inputBoxCls}>
                <Mail className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                <input
                  type="email"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => {
                    setRegEmail(e.target.value);
                    setError('');
                  }}
                  placeholder={isSeller ? 'contacto@tutienda.ec' : 'tu@correo.com'}
                  className={inputCls}
                  required
                />
              </div>
            </label>

            <label className="block">
              <span className={labelCls}>
                {isSeller
                  ? 'Dirección del local o punto de despacho'
                  : 'Dirección de entrega principal (opcional)'}
              </span>
              <div className={inputBoxCls}>
                <MapPin className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                <input
                  type="text"
                  autoComplete="street-address"
                  value={direccionPrincipal}
                  onChange={(e) => {
                    setDireccionPrincipal(e.target.value);
                    setError('');
                  }}
                  placeholder={
                    isSeller
                      ? 'Ej: Av. Maldonado y Morales, local 4'
                      : 'Ej: Calle Principal N12-34 y Secundaria'
                  }
                  className={inputCls}
                  required={isSeller}
                />
              </div>
            </label>

            <label className="block">
              <span className={labelCls}>Contraseña</span>
              <div className={inputBoxCls}>
                <Lock className="h-4 w-4 shrink-0 text-[#7C9A7F]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => {
                    setRegPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Mínimo 8 caracteres"
                  className={inputCls}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="text-[#6B7A6B] transition hover:text-[#4A6B4E]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            {/* Consentimiento LOPDP obligatorio */}
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-[#F7F5EC] p-3.5 text-xs leading-relaxed text-[#2F3A2F]/80">
              <input
                type="checkbox"
                checked={aceptaPrivacidad}
                onChange={(e) => {
                  setAceptaPrivacidad(e.target.checked);
                  setError('');
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#4A6B4E] accent-[#4A6B4E]"
              />
              <span>
                He leído y acepto la Política de Privacidad y Protección de Datos Personales
                (LOPDP).
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#4A6B4E] px-5 py-3.5 text-sm font-bold text-[#F7F5EC] shadow-md shadow-[#4A6B4E]/20 transition hover:bg-[#3B573E] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting
                ? 'Creando cuenta…'
                : isSeller
                  ? 'Registrarme como vendedor'
                  : 'Crear cuenta'}
            </button>

            <div className="pt-2 text-center text-sm text-[#2F3A2F]/70">
              ¿Ya tienes una cuenta en BigBan?{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-bold text-[#4A6B4E] hover:underline"
              >
                Inicia sesión
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 border-t border-[#D9E7D6]/80 pt-4 text-center">
          <Link
            to="/catalogo"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B7A6B] transition hover:text-[#4A6B4E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver al catálogo
          </Link>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-[#2F3A2F]/45">
        © Horizonte Sostenible · BigBangDelivery · Ecuador
      </p>
    </div>
  );
};

export default LoginPage;
