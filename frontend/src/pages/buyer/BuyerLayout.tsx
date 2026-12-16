import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  ShoppingBasket,
  Sprout,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useCatalogoComprador } from './catalogoAdapter';
import type { CatalogoComprador } from './catalogoAdapter';
import logoHorizonte from './assets/logoHorizonte.jpg';

export type BuyerOutletContext = CatalogoComprador;

export const BuyerLayout = () => {
  const catalogo = useCatalogoComprador();
  const { isAuthenticated, usuario, logout } = useAuth();
  const { totals } = useCart();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  const displayName = usuario?.nombres
    ? `${usuario.nombres} ${usuario.apellidos ?? ''}`.trim()
    : usuario?.email ?? '';

  const staffPanelPath =
    usuario?.rol === 'administrador'
      ? '/admin/dashboard'
      : usuario?.rol === 'vendedor'
        ? '/vendedor/resumen'
        : null;

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    navigate('/login', { replace: true });
  };

  const navLinkCls = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-sm font-semibold transition ${
      isActive
        ? 'bg-[#F7F3E8] text-[#2F3A2F] shadow-sm'
        : 'text-[#F7F3E8]/90 hover:bg-[#F7F3E8]/15 hover:text-[#F7F3E8]'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3E8] font-sans text-[#2F3A2F] antialiased">
      <header className="sticky top-0 z-30 bg-[#4F6F52] shadow-md shadow-[#4F6F52]/20">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:h-18 sm:px-6 lg:px-8">
          {/* Logo BigBan -> Portada / */}
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7F3E8] p-0.5">
              <img
                src={logoHorizonte}
                alt="Horizonte Sostenible"
                className="h-full w-full object-contain mix-blend-multiply"
              />
            </span>
            <span className="leading-none">
              <span className="block text-xl font-black lowercase tracking-tight text-[#F7F3E8]">
                big<span className="text-[#DCE8D2]">ban</span>
              </span>
              <span className="hidden text-[9px] font-medium uppercase tracking-[0.2em] text-[#DCE8D2] sm:block">
                Horizonte Sostenible
              </span>
            </span>
          </Link>

          {/* Enlaces principales escritorio */}
          <nav aria-label="Navegación de tienda" className="hidden items-center gap-1.5 md:flex">
            <NavLink to="/" end className={navLinkCls}>
              <Sprout className="h-4 w-4" />
              Quiénes somos
            </NavLink>
            <NavLink to="/catalogo" className={navLinkCls}>
              <Package className="h-4 w-4" />
              Catálogo
            </NavLink>
            <NavLink to="/mis-compras" className={navLinkCls}>
              <Receipt className="h-4 w-4" />
              Mis compras
            </NavLink>
            {staffPanelPath && (
              <Link
                to={staffPanelPath}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#DCE8D2]/20 px-3.5 py-2 text-sm font-semibold text-[#F7F3E8] transition hover:bg-[#DCE8D2]/30"
              >
                <LayoutDashboard className="h-4 w-4" />
                Mi panel
              </Link>
            )}
          </nav>

          {/* Acciones derecha: Carrito + Sesión */}
          <div className="flex items-center gap-2">
            <NavLink
              to="/carrito"
              aria-label={`Ir al carrito (${totals.itemCount} artículos)`}
              className={({ isActive }) =>
                `relative inline-flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-[#F7F3E8] text-[#2F3A2F]'
                    : 'bg-[#F7F3E8]/15 text-[#F7F3E8] hover:bg-[#F7F3E8]/25'
                }`
              }
            >
              <ShoppingBasket className="h-5 w-5" />
              <span className="hidden sm:inline">Carrito</span>
              {totals.itemCount > 0 && (
                <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#DCE8D2] px-1.5 text-[11px] font-extrabold text-[#2F3A2F]">
                  {totals.itemCount}
                </span>
              )}
            </NavLink>

            <div className="hidden items-center gap-2 border-l border-[#F7F3E8]/20 pl-2.5 md:flex">
              {isAuthenticated && usuario ? (
                <>
                  <span className="inline-flex items-center gap-2 rounded-2xl bg-[#F7F3E8]/10 px-3 py-2 text-xs font-semibold text-[#F7F3E8]">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#DCE8D2] text-[11px] font-extrabold text-[#2F3A2F]">
                      {displayName.charAt(0).toUpperCase()}
                    </span>
                    <span className="max-w-[9rem] truncate">{displayName}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F2D9D0] px-3.5 py-2 text-xs font-bold text-[#9A3F2A] transition hover:bg-[#EBC6B9]"
                  >
                    <LogOut className="h-4 w-4" />
                    Cerrar sesión
                  </button>
                </>
              ) : (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F7F3E8] px-4 py-2 text-sm font-bold text-[#2F3A2F] shadow-sm transition hover:bg-[#DCE8D2]"
                >
                  <UserRound className="h-4 w-4 text-[#4F6F52]" />
                  Iniciar sesión
                </Link>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F7F3E8]/15 text-[#F7F3E8] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Menú móvil */}
        {mobileMenuOpen && (
          <div className="border-t border-[#F7F3E8]/15 bg-[#3F5C42] px-4 py-4 md:hidden">
            <div className="flex flex-col gap-2">
              <NavLink
                to="/"
                end
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkCls}
              >
                <Sprout className="h-4 w-4" />
                Quiénes somos
              </NavLink>
              <NavLink
                to="/catalogo"
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkCls}
              >
                <Package className="h-4 w-4" />
                Catálogo
              </NavLink>
              <NavLink
                to="/mis-compras"
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkCls}
              >
                <Receipt className="h-4 w-4" />
                Mis compras
              </NavLink>
              {staffPanelPath && (
                <Link
                  to={staffPanelPath}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#DCE8D2]/20 px-3.5 py-2.5 text-sm font-semibold text-[#F7F3E8]"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Ir a mi panel
                </Link>
              )}

              <div className="mt-2 border-t border-[#F7F3E8]/15 pt-3">
                {isAuthenticated && usuario ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5 rounded-2xl bg-[#F7F3E8]/10 px-3.5 py-2.5 text-sm font-semibold text-[#F7F3E8]">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#DCE8D2] text-xs font-extrabold text-[#2F3A2F]">
                        {displayName.charAt(0).toUpperCase()}
                      </span>
                      <span className="truncate">{displayName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F2D9D0] px-4 py-2.5 text-sm font-bold text-[#9A3F2A]"
                    >
                      <LogOut className="h-4 w-4" />
                      Cerrar sesión
                    </button>
                  </div>
                ) : (
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F7F3E8] px-4 py-2.5 text-sm font-bold text-[#2F3A2F]"
                  >
                    <UserRound className="h-4 w-4 text-[#4F6F52]" />
                    Iniciar sesión
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 pb-16">
        <Outlet context={catalogo} />
      </main>

      <footer className="border-t border-[#2F3A2F]/10 py-6 text-center text-xs text-[#2F3A2F]/55">
        © Fundación Horizonte Sostenible · BigBan · Agricultura Sostenible · Ecuador
      </footer>
    </div>
  );
};

export default BuyerLayout;
