import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Receipt,
  ShieldCheck,
  Store,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { adminService } from '../../services/admin.service';
import type { AdminOutletContext } from './components/context';
import { isPendingStory } from './components/labels';
import { Avatar } from './components/parts';
import { BrandInline, Container } from './components/ui';
import { normalizeEstado } from './components/utils';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
}

const isDesktop = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

const SECTION_TITLES: Record<string, string> = {
  dashboard: 'Resumen',
  approvals: 'Aprobaciones',
  stores: 'Tiendas',
  orders: 'Pedidos',
  users: 'Usuarios',
  categories: 'Categorías',
  subscriptions: 'Suscripciones',
  stories: 'Historias',
};

export const AdminLayout = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { usuario, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(isDesktop);
  const [pendingCount, setPendingCount] = useState<number>(0);

  const adminDisplayName = usuario?.nombres
    ? `${usuario.nombres} ${usuario.apellidos ?? ''}`.trim()
    : 'Administrador General';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const segments = pathname.split('/').filter(Boolean);
  const section = segments[1] ?? 'dashboard';
  const hasDetailSegment = section === 'stores' && Boolean(segments[2]);

  const refreshPendingCount = useCallback(async () => {
    try {
      const [tiendas, historias] = await Promise.all([
        adminService.getTiendas(),
        adminService.getHistorias(),
      ]);
      const tiendasPendientes = tiendas.filter(
        (tienda) => normalizeEstado(tienda.estado) === 'pendiente',
      ).length;
      const historiasPendientes = historias.filter((historia) =>
        isPendingStory(historia.estado),
      ).length;
      setPendingCount(tiendasPendientes + historiasPendientes);
    } catch {
      // Mantiene el contador anterior si falla la consulta de fondo
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const syncPending = async () => {
      try {
        const [tiendas, historias] = await Promise.all([
          adminService.getTiendas(),
          adminService.getHistorias(),
        ]);
        if (cancelled) return;
        const tiendasPendientes = tiendas.filter(
          (tienda) => normalizeEstado(tienda.estado) === 'pendiente',
        ).length;
        const historiasPendientes = historias.filter((historia) =>
          isPendingStory(historia.estado),
        ).length;
        setPendingCount(tiendasPendientes + historiasPendientes);
      } catch {
        // Mantiene el contador anterior si falla la consulta de fondo
      }
    };
    void syncPending();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDesktop()) setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  const closeOnMobile = () => {
    if (!isDesktop()) setSidebarOpen(false);
  };

  const groups: { title: string; items: NavItem[] }[] = useMemo(
    () => [
      {
        title: 'Principal',
        items: [
          { to: '/admin/dashboard', label: 'Resumen', icon: LayoutDashboard },
          {
            to: '/admin/approvals',
            label: 'Aprobaciones',
            icon: ClipboardCheck,
            badge: pendingCount,
          },
        ],
      },
      {
        title: 'Gestión',
        items: [
          { to: '/admin/stores', label: 'Tiendas', icon: Store },
          { to: '/admin/orders', label: 'Pedidos', icon: Receipt },
          { to: '/admin/users', label: 'Usuarios', icon: Users },
        ],
      },
      {
        title: 'Plataforma',
        items: [
          { to: '/admin/categories', label: 'Categorías', icon: Layers },
          { to: '/admin/subscriptions', label: 'Suscripciones', icon: CreditCard },
        ],
      },
    ],
    [pendingCount],
  );

  const outletContext = useMemo<AdminOutletContext>(
    () => ({ pendingCount, refreshPendingCount }),
    [pendingCount, refreshPendingCount],
  );

  return (
    <div className="flex min-h-screen bg-[#F7F5EC]">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-[#2F3A2F]/45 backdrop-blur-[2px] lg:hidden"
        />
      )}

      <aside
        inert={!sidebarOpen}
        aria-label="Menú del administrador"
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col bg-[#FFFFFF] shadow-2xl transition-transform duration-300 lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:max-w-none lg:shrink-0 lg:self-start lg:shadow-none lg:ring-1 lg:ring-black/5 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:hidden'
        }`}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <BrandInline subtitle="Administración" />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Cerrar menú"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F7F5EC] text-[#2F3A2F] transition active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-4 mb-2 flex items-center gap-3 rounded-2xl bg-[#F7F5EC] p-3">
          <Avatar name={adminDisplayName} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#2F3A2F]">{adminDisplayName}</p>
            <p className="flex items-center gap-1.5 text-xs text-[#6B7A6B]">
              <ShieldCheck className="h-3.5 w-3.5" /> Acceso total
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-4 py-3">
          {groups.map((group) => (
            <div key={group.title}>
              <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-[#6B7A6B]">
                {group.title}
              </p>
              <div className="space-y-1">
                {group.items.map(({ to, label, icon: Icon, badge }) => (
                  <NavLink
                    key={to}
                    to={to}
                    onClick={closeOnMobile}
                    className={({ isActive }) =>
                      `flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                        isActive
                          ? 'bg-[#4A6B4E] text-[#F7F5EC]'
                          : 'text-[#2F3A2F] hover:bg-[#D9E7D6]/60'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                            isActive ? 'bg-white/20' : 'bg-[#D9E7D6] text-[#4A6B4E]'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="flex-1">{label}</span>
                        {badge !== undefined && badge > 0 && (
                          <span
                            className={`flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                              isActive
                                ? 'bg-[#F7F5EC] text-[#4A6B4E]'
                                : 'bg-[#B4533C] text-white'
                            }`}
                          >
                            {badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-1 border-t border-[#2F3A2F]/10 p-4">
          <Link
            to="/comprador"
            onClick={closeOnMobile}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold text-[#2F3A2F] transition hover:bg-[#D9E7D6]/60"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#D9E7D6] text-[#4A6B4E]">
              <Store className="h-4 w-4" />
            </span>
            Ver como comprador
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold text-[#9A3F2A] transition hover:bg-[#F2D9D0]/70"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F2D9D0] text-[#9A3F2A]">
              <LogOut className="h-4 w-4" />
            </span>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1 pb-16">
        <header className="sticky top-0 z-20 bg-[#2F3A2F] shadow-md shadow-[#2F3A2F]/20">
          <Container className="flex items-center gap-3 py-3 md:py-4">
            <button
              type="button"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={sidebarOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={sidebarOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F7F5EC]/15 transition active:scale-90"
            >
              <Menu className="h-5 w-5 text-[#F7F5EC]" />
            </button>

            <div className={`hidden md:block ${sidebarOpen ? 'lg:hidden' : ''}`}>
              <BrandInline onDark subtitle="Administración" />
            </div>

            <h1 className="min-w-0 truncate text-base font-bold text-[#F7F5EC] md:hidden lg:block lg:text-lg">
              {hasDetailSegment ? 'Detalle de tienda' : SECTION_TITLES[section] ?? 'Administración'}
            </h1>

            <span className="ml-auto hidden items-center gap-1.5 rounded-full bg-[#F7F5EC]/15 px-3 py-1.5 text-xs font-semibold text-[#F7F5EC] sm:flex">
              <ShieldCheck className="h-4 w-4" /> Administrador
            </span>

            <Link
              to="/admin/approvals"
              aria-label={
                pendingCount > 0 ? `${pendingCount} aprobaciones pendientes` : 'Aprobaciones'
              }
              className="relative ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F7F5EC]/15 transition hover:bg-[#F7F5EC]/25 sm:ml-0"
            >
              <Bell className="h-5 w-5 text-[#F7F5EC]" />
              {pendingCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#F7F5EC] px-1 text-[11px] font-bold text-[#4A6B4E]">
                  {pendingCount}
                </span>
              )}
            </Link>
          </Container>
        </header>

        <Container className="pt-5 sm:pt-8">
          <Outlet context={outletContext} />
        </Container>

        <footer className="mt-12 border-t border-[#2F3A2F]/10 py-6 text-center text-xs text-[#2F3A2F]/50">
          © Horizonte Sostenible · BigBangDelivery · Panel de administración
        </footer>
      </div>
    </div>
  );
};

export default AdminLayout;
