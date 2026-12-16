import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Droplets,
  HeartHandshake,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Recycle,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sprout,
  Store,
  Truck,
  UserRound,
  Wrench,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type { RolUsuario } from '../types';
import logoHorizonte from './buyer/assets/logoHorizonte.jpg';

const panelPathByRole = (rol: RolUsuario): string => {
  switch (rol) {
    case 'administrador':
      return '/admin/dashboard';
    case 'vendedor':
      return '/vendedor/resumen';
    default:
      return '/mis-compras';
  }
};

const PILLARS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Droplets,
    title: 'Agricultura hidropónica y orgánica',
    text: 'Hortalizas, frutas y alimentos de productores comunitarios y los invernaderos de la Fundación Horizonte Sostenible.',
  },
  {
    icon: HeartHandshake,
    title: 'Economía popular y solidaria',
    text: 'Cada compra apoya directamente a pequeños agricultores, artesanos y prestadores de servicios locales verificados.',
  },
  {
    icon: ShieldCheck,
    title: 'Tiendas y servicios aprobados',
    text: 'Cada comercio, producto y prestador pasa por revisión administrativa para garantizar confianza y transparencia.',
  },
];

const HOW_IT_WORKS: { step: string; title: string; text: string; icon: LucideIcon }[] = [
  {
    step: '01',
    title: 'Explora el catálogo',
    text: 'Encuentra productos frescos, despensa artesanal y servicios comunales en tu zona.',
    icon: ShoppingBasket,
  },
  {
    step: '02',
    title: 'Arma tu carrito real',
    text: 'Combina productos de distintas tiendas con IVA transparente (0% / 15%) y envío gratis desde $20.',
    icon: Sprout,
  },
  {
    step: '03',
    title: 'Recibe en tu puerta',
    text: 'Paga en efectivo contra entrega o por transferencia directa y haz seguimiento en Mis compras.',
    icon: Truck,
  },
];

export const LandingPage = () => {
  const { isAuthenticated, usuario, logout } = useAuth();
  const { totals } = useCart();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const displayName = usuario?.nombres
    ? `${usuario.nombres} ${usuario.apellidos ?? ''}`.trim()
    : usuario?.email ?? '';

  const panelPath = usuario ? panelPathByRole(usuario.rol) : '/mis-compras';

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F7F3E8] text-[#2F3A2F] antialiased">
      {/* Barra de navegación superior */}
      <header className="sticky top-0 z-30 border-b border-[#2F3A2F]/10 bg-[#FFFFFF]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-6 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7F3E8] p-0.5 ring-1 ring-[#4F6F52]/15">
              <img
                src={logoHorizonte}
                alt="Fundación Horizonte Sostenible"
                className="h-full w-full object-contain mix-blend-multiply"
              />
            </span>
            <span className="leading-none">
              <span className="block text-xl font-black lowercase tracking-tight text-[#2F3A2F]">
                big<span className="text-[#4F6F52]">ban</span>
              </span>
              <span className="hidden text-[9px] font-semibold uppercase tracking-[0.2em] text-[#6B7A6B] sm:block">
                Horizonte Sostenible
              </span>
            </span>
          </Link>

          {/* Navegación escritorio */}
          <nav aria-label="Navegación principal" className="hidden items-center gap-2.5 md:flex">
            <Link
              to="/catalogo"
              className="inline-flex items-center gap-2 rounded-2xl bg-[#DCE8D2]/70 px-4 py-2.5 text-sm font-semibold text-[#2F3A2F] transition hover:bg-[#DCE8D2]"
            >
              <ShoppingBasket className="h-4 w-4 text-[#4F6F52]" />
              Explorar catálogo
            </Link>

            {totals.itemCount > 0 && (
              <Link
                to="/carrito"
                aria-label={`Carrito con ${totals.itemCount} productos`}
                className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F7F3E8] text-[#4F6F52] ring-1 ring-[#4F6F52]/15 transition hover:bg-[#DCE8D2]/70"
              >
                <ShoppingBasket className="h-4 w-4" />
                <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#4F6F52] px-1 text-[11px] font-bold text-[#F7F3E8]">
                  {totals.itemCount}
                </span>
              </Link>
            )}

            {isAuthenticated && usuario ? (
              <div className="flex items-center gap-2 border-l border-[#2F3A2F]/10 pl-3">
                <span className="inline-flex items-center gap-2 rounded-2xl bg-[#F7F3E8] px-3 py-2 text-sm font-semibold text-[#2F3A2F]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#4F6F52] text-xs font-bold text-[#F7F3E8]">
                    {displayName.charAt(0).toUpperCase()}
                  </span>
                  <span className="max-w-[10rem] truncate">{displayName}</span>
                </span>
                <Link
                  to={panelPath}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#4F6F52] px-4 py-2.5 text-sm font-semibold text-[#F7F3E8] shadow-sm transition hover:bg-[#435E46]"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Ir a mi panel
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F2D9D0]/70 px-3.5 py-2.5 text-sm font-semibold text-[#9A3F2A] transition hover:bg-[#F2D9D0]"
                >
                  <LogOut className="h-4 w-4" />
                  Cerrar sesión
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 border-l border-[#2F3A2F]/10 pl-3">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-semibold text-[#2F3A2F] ring-1 ring-[#2F3A2F]/15 transition hover:bg-[#F7F3E8]"
                >
                  <UserRound className="h-4 w-4 text-[#4F6F52]" />
                  Iniciar sesión
                </Link>
                <Link
                  to="/login?modo=registro"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#4F6F52] px-4 py-2.5 text-sm font-semibold text-[#F7F3E8] shadow-sm transition hover:bg-[#435E46]"
                >
                  Crear cuenta
                </Link>
              </div>
            )}
          </nav>

          {/* Botón móvil */}
          <div className="flex items-center gap-2 md:hidden">
            <Link
              to="/catalogo"
              className="rounded-xl bg-[#DCE8D2] px-3 py-2 text-xs font-bold text-[#2F3A2F]"
            >
              Catálogo
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7F3E8] text-[#2F3A2F] ring-1 ring-black/10"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Menú desplegable móvil */}
        {mobileMenuOpen && (
          <div className="border-t border-[#2F3A2F]/10 bg-[#FFFFFF] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-2.5">
              <Link
                to="/catalogo"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2 rounded-2xl bg-[#DCE8D2]/70 px-4 py-3 text-sm font-semibold text-[#2F3A2F]"
              >
                <ShoppingBasket className="h-4 w-4 text-[#4F6F52]" />
                Explorar catálogo
              </Link>

              {isAuthenticated && usuario ? (
                <>
                  <div className="flex items-center gap-2.5 rounded-2xl bg-[#F7F3E8] px-4 py-3 text-sm font-semibold text-[#2F3A2F]">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#4F6F52] text-xs font-bold text-[#F7F3E8]">
                      {displayName.charAt(0).toUpperCase()}
                    </span>
                    <span className="truncate">{displayName}</span>
                  </div>
                  <Link
                    to={panelPath}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-4 py-3 text-sm font-semibold text-[#F7F3E8]"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    Ir a mi panel
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#F2D9D0] px-4 py-3 text-sm font-semibold text-[#9A3F2A]"
                  >
                    <LogOut className="h-4 w-4" />
                    Cerrar sesión
                  </button>
                </>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#FFFFFF] px-4 py-3 text-sm font-semibold text-[#2F3A2F] ring-1 ring-[#2F3A2F]/15"
                  >
                    Iniciar sesión
                  </Link>
                  <Link
                    to="/login?modo=registro"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-4 py-3 text-sm font-semibold text-[#F7F3E8]"
                  >
                    Crear cuenta
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Hero principal */}
      <main>
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#DCE8D2] lg:-right-36 lg:-top-32 lg:h-[32rem] lg:w-[32rem]" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-[#DCE8D2]/70 lg:h-[26rem] lg:w-[26rem]" />
          <Leaf className="pointer-events-none absolute right-12 top-24 hidden h-10 w-10 rotate-45 text-[#4F6F52]/25 lg:block" />

          <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:px-8 lg:py-24">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] px-4 py-1.5 text-xs font-semibold text-[#4F6F52] shadow-sm ring-1 ring-[#4F6F52]/15">
                <Sparkles className="h-3.5 w-3.5" />
                Fundación Horizonte Sostenible · Agricultura Sostenible
              </div>

              <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-[#2F3A2F] sm:text-5xl lg:text-6xl">
                Productos frescos,
                <br />
                <span className="text-[#4F6F52]">cultivados con propósito</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#2F3A2F]/70 sm:text-lg">
                Conectamos la agricultura sostenible, los invernaderos hidropónicos y los
                emprendimientos comunitarios de la <b>Fundación Horizonte Sostenible</b> directo
                con tu hogar. Compra productos locales y solicita servicios verificados en un solo
                lugar.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-semibold text-[#4F6F52]">
                <span className="flex items-center gap-1.5">
                  <Droplets className="h-4 w-4" /> Hidropónico y agroecológico
                </span>
                <span className="flex items-center gap-1.5">
                  <Recycle className="h-4 w-4" /> Comercio justo
                </span>
                <span className="flex items-center gap-1.5">
                  <Truck className="h-4 w-4" /> Envío gratis desde $20
                </span>
              </div>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  to="/catalogo"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-7 py-4 text-base font-bold text-[#F7F3E8] shadow-lg shadow-[#4F6F52]/25 transition hover:bg-[#435E46] active:scale-[0.98]"
                >
                  Explorar productos
                  <ArrowRight className="h-5 w-5" />
                </Link>
                <Link
                  to="/login?modo=registro&rol=vendedor"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#FFFFFF] px-6 py-4 text-base font-bold text-[#2F3A2F] shadow-sm ring-1 ring-[#4F6F52]/20 transition hover:bg-[#DCE8D2]/50 active:scale-[0.98]"
                >
                  <Store className="h-5 w-5 text-[#4F6F52]" />
                  Vender en BigBan
                </Link>
              </div>
            </div>

            {/* Tarjeta visual de marca */}
            <div className="flex flex-col items-center">
              <div className="w-full max-w-md rounded-[2.25rem] bg-[#FFFFFF] p-8 text-center shadow-xl shadow-[#4F6F52]/10 ring-1 ring-[#4F6F52]/10 sm:p-10">
                <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-3xl bg-[#F7F3E8] p-4 sm:h-52 sm:w-52">
                  <img
                    src={logoHorizonte}
                    alt="Logo BigBan - Fundación Horizonte Sostenible"
                    className="h-full w-full object-contain mix-blend-multiply"
                  />
                </div>
                <div className="mt-5 leading-none">
                  <span className="text-4xl font-black lowercase tracking-tight text-[#2F3A2F] sm:text-5xl">
                    big<span className="text-[#4F6F52]">ban</span>
                  </span>
                  <p className="mt-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#6B7A6B]">
                    by Fundación Horizonte Sostenible
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-3 text-left">
                  <Link
                    to="/catalogo"
                    className="rounded-2xl bg-[#F7F3E8] p-3.5 transition hover:bg-[#DCE8D2]/70"
                  >
                    <Sprout className="h-5 w-5 text-[#4F6F52]" />
                    <p className="mt-2 text-sm font-bold text-[#2F3A2F]">Productos frescos</p>
                    <p className="text-xs text-[#2F3A2F]/60">0% IVA en alimentos naturales</p>
                  </Link>
                  <Link
                    to="/catalogo?tipo=servicios"
                    className="rounded-2xl bg-[#F7F3E8] p-3.5 transition hover:bg-[#DCE8D2]/70"
                  >
                    <Wrench className="h-5 w-5 text-[#4F6F52]" />
                    <p className="mt-2 text-sm font-bold text-[#2F3A2F]">Servicios locales</p>
                    <p className="text-xs text-[#2F3A2F]/60">Profesionales verificados</p>
                  </Link>
                </div>

                <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-[#DCE8D2]/60 px-4 py-2.5 text-xs font-semibold text-[#3E5C41]">
                  <BadgeCheck className="h-4 w-4 shrink-0" />
                  Usa el cupón <b>HORIZONTE10</b> y obtén 10% en tu primer pedido
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pilares del proyecto */}
        <section className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <span className="rounded-full bg-[#DCE8D2] px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-[#3E5C41]">
              Impacto comunitario
            </span>
            <h2 className="mt-3 text-2xl font-extrabold text-[#2F3A2F] sm:text-3xl">
              Una plataforma hecha para fortalecer la economía local
            </h2>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="rounded-3xl bg-[#FFFFFF] p-6 shadow-sm ring-1 ring-black/5"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DCE8D2] text-[#4F6F52]">
                  <Icon className="h-6 w-6" />
                </span>
                <h3 className="mt-4 text-lg font-extrabold text-[#2F3A2F]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#2F3A2F]/65">{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Cómo funciona */}
        <section className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          <div className="rounded-[2.25rem] bg-[#4F6F52] p-6 text-[#F7F3E8] shadow-xl shadow-[#4F6F52]/15 sm:p-10 lg:p-12">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#DCE8D2]">
                  Compra con confianza
                </p>
                <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                  ¿Cómo funciona BigBan?
                </h2>
              </div>
              <Link
                to="/catalogo"
                className="inline-flex w-fit items-center gap-2 rounded-2xl bg-[#F7F3E8] px-5 py-3 text-sm font-bold text-[#2F3A2F] transition hover:bg-[#DCE8D2]"
              >
                Ir al catálogo
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {HOW_IT_WORKS.map(({ step, title, text, icon: Icon }) => (
                <div
                  key={step}
                  className="rounded-3xl bg-[#F7F3E8]/10 p-5 ring-1 ring-[#F7F3E8]/15"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#DCE8D2] text-[#4F6F52]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-sm font-bold text-[#DCE8D2]">{step}</span>
                  </div>
                  <h3 className="mt-4 text-base font-extrabold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#DCE8D2]/90">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#2F3A2F]/10 bg-[#FFFFFF]/60 py-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-4 px-4 text-center text-xs text-[#2F3A2F]/60 sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <p>© Fundación Horizonte Sostenible · BigBan · Agricultura Sostenible · Ecuador</p>
          <div className="flex flex-wrap items-center justify-center gap-4 font-semibold text-[#4F6F52]">
            <Link to="/catalogo" className="hover:underline">
              Catálogo
            </Link>
            <Link to="/mis-compras" className="hover:underline">
              Mis compras
            </Link>
            <Link to="/login?modo=registro&rol=vendedor" className="hover:underline">
              Vender en BigBan
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
