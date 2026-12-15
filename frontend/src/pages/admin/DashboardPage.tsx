import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Package,
  Receipt,
  RefreshCw,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  adminService,
  type AdminPedido,
  type AdminSuscripcion,
  type AdminTienda,
  type DashboardStats,
} from '../../services/admin.service';
import type { SolicitudHistoriaProducto } from '../../types';
import { isPendingStory } from './components/labels';
import { Avatar } from './components/parts';
import {
  isCancelledOrder,
  isPendingOrder,
  lastSevenDays,
  monthStart,
  salesByStore,
  sumStoreSales,
} from './components/stats';
import {
  Button,
  Card,
  FeedbackBanner,
  LoadingState,
  PageHeading,
  Pill,
  SectionTitle,
  StatCard,
} from './components/ui';
import {
  dateKey,
  daysUntil,
  extractErrorMessage,
  money,
  normalizeEstado,
  prettyStamp,
  weekdayShort,
} from './components/utils';

interface ActivityItem {
  id: string;
  texto: string;
  fecha: string;
  tono: 'ok' | 'warn' | 'bad';
  to?: string;
}

export const DashboardPage = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [tiendas, setTiendas] = useState<AdminTienda[]>([]);
  const [pedidos, setPedidos] = useState<AdminPedido[]>([]);
  const [historias, setHistorias] = useState<SolicitudHistoriaProducto[]>([]);
  const [suscripciones, setSuscripciones] = useState<AdminSuscripcion[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const fetchDashboard = useCallback(async () => {
    const [statsData, tiendasData, pedidosData, historiasData, suscripcionesData] =
      await Promise.all([
        adminService.getDashboardStats(),
        adminService.getTiendas(),
        adminService.getPedidos(),
        adminService.getHistorias(),
        adminService.getSuscripciones(),
      ]);
    return { statsData, tiendasData, pedidosData, historiasData, suscripcionesData };
  }, []);

  const reloadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchDashboard();
      setStats(data.statsData);
      setTiendas(data.tiendasData);
      setPedidos(data.pedidosData);
      setHistorias(data.historiasData);
      setSuscripciones(data.suscripcionesData);
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudo cargar el resumen de administración.'));
    } finally {
      setLoading(false);
    }
  }, [fetchDashboard]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const data = await fetchDashboard();
        if (cancelled) return;
        setStats(data.statsData);
        setTiendas(data.tiendasData);
        setPedidos(data.pedidosData);
        setHistorias(data.historiasData);
        setSuscripciones(data.suscripcionesData);
      } catch (err) {
        if (!cancelled) {
          setError(extractErrorMessage(err, 'No se pudo cargar el resumen de administración.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [fetchDashboard]);

  const pendingStoresCount = useMemo(
    () =>
      stats?.tiendasPendientes ??
      tiendas.filter((tienda) => normalizeEstado(tienda.estado) === 'pendiente').length,
    [stats, tiendas],
  );

  const pendingStoriesCount = useMemo(
    () =>
      stats?.historiasPendientes ??
      historias.filter((historia) => isPendingStory(historia.estado)).length,
    [stats, historias],
  );

  const pendingProductsCount = stats?.productosPendientes ?? 0;
  const pendingTotal = pendingProductsCount + pendingStoresCount + pendingStoriesCount;
  const activeStores = useMemo(
    () => tiendas.filter((tienda) => normalizeEstado(tienda.estado) === 'aprobado').length,
    [tiendas],
  );
  const suspendedStores = useMemo(
    () => tiendas.filter((tienda) => normalizeEstado(tienda.estado) === 'suspendido').length,
    [tiendas],
  );

  const monthSales = useMemo(() => salesByStore(pedidos, tiendas, monthStart()), [pedidos, tiendas]);
  const monthTotals = useMemo(() => sumStoreSales(monthSales), [monthSales]);
  const allTimeTotals = useMemo(
    () => sumStoreSales(salesByStore(pedidos, tiendas)),
    [pedidos, tiendas],
  );

  const week = useMemo(() => lastSevenDays(pedidos), [pedidos]);
  const weekMax = Math.max(...week.map((day) => day.total), 1);
  const weekTotal = week.reduce((acc, day) => acc + day.total, 0);
  const todayKey = dateKey(new Date());

  const topStores = useMemo(() => {
    const storeById = new Map(tiendas.map((tienda) => [tienda.id, tienda]));
    return monthSales
      .filter((item) => item.subtotal > 0)
      .sort((a, b) => b.subtotal - a.subtotal)
      .slice(0, 5)
      .map((item) => ({ ...item, store: storeById.get(item.tiendaId) }))
      .filter((item): item is typeof item & { store: AdminTienda } => Boolean(item.store));
  }, [monthSales, tiendas]);

  const openOrders = useMemo(() => pedidos.filter(isPendingOrder).length, [pedidos]);
  const cancelledOrders = useMemo(() => pedidos.filter(isCancelledOrder).length, [pedidos]);

  const expiringSubscriptions = useMemo(() => {
    const storeById = new Map(tiendas.map((tienda) => [tienda.id, tienda]));
    return suscripciones
      .filter((sub) => {
        if (normalizeEstado(sub.estado) !== 'activa') return false;
        const remaining = daysUntil(sub.fechaFin);
        return remaining !== null && remaining <= 7;
      })
      .map((sub) => ({
        sub,
        days: daysUntil(sub.fechaFin) ?? 0,
        storeName: sub.tienda?.nombreComercial ?? storeById.get(sub.tiendaId)?.nombreComercial ?? sub.tiendaId,
      }))
      .sort((a, b) => a.days - b.days)
      .slice(0, 5);
  }, [suscripciones, tiendas]);

  const recentActivity = useMemo<ActivityItem[]>(() => {
    const storeEvents: ActivityItem[] = tiendas.slice(0, 8).map((tienda) => {
      const estado = normalizeEstado(tienda.estado);
      return {
        id: `store-${tienda.id}`,
        texto:
          estado === 'pendiente'
            ? `Tienda “${tienda.nombreComercial}” espera aprobación`
            : estado === 'aprobado'
              ? `Tienda “${tienda.nombreComercial}” activa en el catálogo`
              : `Tienda “${tienda.nombreComercial}” marcada como suspendida`,
        fecha: tienda.fechaCreacion,
        tono: estado === 'aprobado' ? 'ok' : estado === 'pendiente' ? 'warn' : 'bad',
        to: `/admin/stores/${tienda.id}`,
      };
    });

    const storyEvents: ActivityItem[] = historias.slice(0, 8).map((historia) => {
      const estado = normalizeEstado(historia.estado);
      return {
        id: `story-${historia.id}`,
        texto: `Historia ${historia.codigoHistoria} (${historia.nombreProducto}) · ${
          isPendingStory(estado)
            ? 'en revisión'
            : estado === 'rechazada'
              ? 'rechazada'
              : 'publicada'
        }`,
        fecha: historia.fechaCreacion,
        tono: isPendingStory(estado) ? 'warn' : estado === 'rechazada' ? 'bad' : 'ok',
        to: '/admin/approvals?tab=historias',
      };
    });

    const orderEvents: ActivityItem[] = pedidos.slice(0, 8).map((pedido) => {
      const estado = normalizeEstado(pedido.estadoPedido);
      return {
        id: `order-${pedido.id}`,
        texto: `Pedido #${pedido.numeroPedido} de ${pedido.nombreCliente} (${money(pedido.total)})`,
        fecha: pedido.fechaCreacion,
        tono: estado === 'cancelado' ? 'bad' : estado === 'pendiente' ? 'warn' : 'ok',
        to: '/admin/orders',
      };
    });

    return [...storeEvents, ...storyEvents, ...orderEvents]
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
      .slice(0, 6);
  }, [tiendas, historias, pedidos]);

  const queueCards: { label: string; count: number; icon: LucideIcon; to: string }[] = [
    {
      label: 'Productos en revisión',
      count: pendingProductsCount,
      icon: Package,
      to: '/admin/approvals?tab=productos',
    },
    {
      label: 'Tiendas pendientes',
      count: pendingStoresCount,
      icon: Store,
      to: '/admin/approvals?tab=tiendas',
    },
    {
      label: 'Historias en revisión',
      count: pendingStoriesCount,
      icon: BookOpen,
      to: '/admin/approvals?tab=historias',
    },
  ];

  if (loading) {
    return <LoadingState label="Cargando métricas de la plataforma…" />;
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeading
        title="Panel de administración"
        subtitle={
          pendingTotal > 0
            ? `Hay ${pendingTotal} elemento${pendingTotal === 1 ? '' : 's'} esperando tu revisión.`
            : 'No hay aprobaciones pendientes. Todo está al día.'
        }
        action={
          <Button variant="secondary" size="sm" onClick={() => void reloadDashboard()}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
        }
      />

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError('')} />}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          icon={Store}
          label="Tiendas aprobadas"
          value={activeStores}
          hint={`${tiendas.length} registradas · ${stats?.totalUsuarios ?? 0} usuarios`}
        />
        <StatCard
          icon={ClipboardCheck}
          label="Por aprobar"
          value={pendingTotal}
          hint={`${pendingProductsCount} productos · ${pendingStoresCount} tiendas · ${pendingStoriesCount} historias`}
          accent={pendingTotal > 0}
        />
        <StatCard
          icon={Wallet}
          label="Ventas del mes"
          value={money(monthTotals.subtotal)}
          hint={`${monthTotals.orders} pedidos activos (sin IVA)`}
        />
        <StatCard
          icon={Receipt}
          label="Pedidos totales"
          value={stats?.totalPedidos ?? pedidos.length}
          hint={`${openOrders} pendientes · ${cancelledOrders} cancelados`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5 sm:p-6">
            <SectionTitle action={<span className="text-sm font-bold text-[#4A6B4E]">{money(weekTotal)}</span>}>
              Ventas de la plataforma · últimos 7 días
            </SectionTitle>
            <div
              className="flex h-44 items-end gap-2 sm:gap-4"
              role="img"
              aria-label={`Ventas de los últimos 7 días: ${money(weekTotal)} en total`}
            >
              {week.map((day) => (
                <div
                  key={day.key}
                  className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className="text-[10px] font-bold text-[#2F3A2F]/60 sm:text-xs">
                    {day.total > 0 ? `$${Math.round(day.total)}` : ''}
                  </span>
                  <div
                    title={`${day.key}: ${money(day.total)} (${day.orders} pedido${day.orders === 1 ? '' : 's'})`}
                    className={`w-full rounded-t-xl transition-all ${
                      day.total === 0
                        ? 'bg-[#2F3A2F]/10'
                        : day.key === todayKey
                          ? 'bg-[#4A6B4E]'
                          : 'bg-[#7C9A7F]'
                    }`}
                    style={{
                      height: `${Math.max(day.total > 0 ? 8 : 3, (day.total / weekMax) * 100)}%`,
                    }}
                  />
                  <span
                    className={`text-[11px] font-semibold ${
                      day.key === todayKey ? 'text-[#4A6B4E]' : 'text-[#6B7A6B]'
                    }`}
                  >
                    {day.key === todayKey ? 'Hoy' : weekdayShort(day.key)}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <div>
            <SectionTitle
              action={
                <Link
                  to="/admin/approvals"
                  className="flex items-center gap-1 text-sm font-semibold text-[#4A6B4E] hover:underline"
                >
                  Abrir bandeja <ChevronRight className="h-4 w-4" />
                </Link>
              }
            >
              Bandeja de aprobaciones
            </SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              {queueCards.map(({ label, count, icon: Icon, to }) => (
                <Link
                  key={label}
                  to={to}
                  className="flex items-center gap-4 rounded-3xl bg-[#FFFFFF] p-4 ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md sm:p-5"
                >
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                      count > 0
                        ? 'bg-[#F8EBC2] text-[#8A6D12]'
                        : 'bg-[#D9E7D6] text-[#4A6B4E]'
                    }`}
                  >
                    <Icon className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-2xl font-extrabold text-[#2F3A2F]">{count}</p>
                    <p className="text-sm text-[#2F3A2F]/60">{label}</p>
                  </div>
                  <ChevronRight className="h-5 w-5 text-[#7C9A7F]" />
                </Link>
              ))}
            </div>
          </div>

          <Card className="p-5 sm:p-6">
            <SectionTitle>Actividad reciente</SectionTitle>
            {recentActivity.length > 0 ? (
              <ul className="space-y-3">
                {recentActivity.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 text-sm">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        item.tono === 'ok'
                          ? 'bg-[#4A6B4E]'
                          : item.tono === 'warn'
                            ? 'bg-[#D9A441]'
                            : 'bg-[#B4533C]'
                      }`}
                    />
                    {item.to ? (
                      <Link
                        to={item.to}
                        className="flex-1 leading-snug text-[#2F3A2F]/85 hover:text-[#4A6B4E] hover:underline"
                      >
                        {item.texto}
                      </Link>
                    ) : (
                      <p className="flex-1 leading-snug text-[#2F3A2F]/85">{item.texto}</p>
                    )}
                    <span className="shrink-0 text-xs text-[#2F3A2F]/45">
                      {prettyStamp(item.fecha)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#2F3A2F]/55">Aún no hay actividad registrada.</p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5 sm:p-6">
            <SectionTitle>Top tiendas del mes</SectionTitle>
            {topStores.length > 0 ? (
              <ol className="space-y-3">
                {topStores.map((item, idx) => (
                  <li key={item.tiendaId}>
                    <Link
                      to={`/admin/stores/${item.tiendaId}`}
                      className="flex items-center gap-3 rounded-2xl p-1 transition hover:bg-[#F7F5EC]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D9E7D6] text-sm font-bold text-[#4A6B4E]">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[#2F3A2F]">
                          {item.store.nombreComercial}
                        </p>
                        <p className="text-xs text-[#2F3A2F]/55">
                          {item.orders} pedido{item.orders === 1 ? '' : 's'}
                        </p>
                      </div>
                      <span className="text-sm font-extrabold text-[#4A6B4E]">
                        {money(item.subtotal)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-[#2F3A2F]/55">Aún no hay ventas registradas este mes.</p>
            )}
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionTitle>Seguimiento</SectionTitle>
            <ul className="space-y-2.5 text-sm">
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[#2F3A2F]/70">
                  <Receipt className="h-4 w-4 text-[#7C9A7F]" /> Pedidos pendientes
                </span>
                <Pill tone={openOrders > 0 ? 'amber' : 'green'}>{openOrders}</Pill>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[#2F3A2F]/70">
                  <Store className="h-4 w-4 text-[#7C9A7F]" /> Tiendas suspendidas
                </span>
                <Pill tone={suspendedStores > 0 ? 'red' : 'green'}>{suspendedStores}</Pill>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[#2F3A2F]/70">
                  <TrendingUp className="h-4 w-4 text-[#7C9A7F]" /> Ventas totales (sin IVA)
                </span>
                <b className="text-[#2F3A2F]">{money(allTimeTotals.subtotal)}</b>
              </li>
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <SectionTitle>Suscripciones por vencer</SectionTitle>
            {expiringSubscriptions.length > 0 ? (
              <ul className="space-y-3">
                {expiringSubscriptions.map(({ sub, days, storeName }) => (
                  <li key={sub.id}>
                    <Link
                      to={`/admin/stores/${sub.tiendaId}`}
                      className="flex items-center gap-3 rounded-2xl p-1 transition hover:bg-[#F7F5EC]"
                    >
                      <Avatar name={storeName} className="h-9 w-9 text-sm" />
                      <p className="min-w-0 flex-1 truncate text-sm font-bold text-[#2F3A2F]">
                        {storeName}
                      </p>
                      <Pill tone={days <= 2 ? 'red' : 'amber'} icon={CalendarClock}>
                        {days <= 0 ? 'Vence hoy' : `${days} día${days === 1 ? '' : 's'}`}
                      </Pill>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl bg-[#D9E7D6]/60 p-4 text-sm text-[#355238]">
                Ninguna suscripción activa vence en los próximos 7 días.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
