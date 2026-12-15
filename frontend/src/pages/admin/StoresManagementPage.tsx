import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  RefreshCw,
  Search,
  ShieldOff,
  Store,
  X,
} from 'lucide-react';
import {
  adminService,
  type AdminPedido,
  type AdminSuscripcion,
  type AdminTienda,
} from '../../services/admin.service';
import type { EstadoTienda, SolicitudHistoriaProducto } from '../../types';
import { useAdminOutletContext } from './components/context';
import { getStoreStatus, getSubscriptionStatus, isPendingStory } from './components/labels';
import { Avatar } from './components/parts';
import { monthStart, salesByStore } from './components/stats';
import {
  Button,
  Card,
  Chip,
  ConfirmModal,
  EmptyState,
  FeedbackBanner,
  LoadingState,
  PageHeading,
  Pill,
} from './components/ui';
import {
  avisoCatalogo,
  extractErrorMessage,
  inputCls,
  money,
  normalizeEstado,
} from './components/utils';

type Filter = 'todos' | EstadoTienda;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todos', label: 'Todas' },
  { id: 'aprobado', label: 'Aprobadas' },
  { id: 'pendiente', label: 'Pendientes' },
  { id: 'suspendido', label: 'Suspendidas' },
];

export const StoresManagementPage = () => {
  const { refreshPendingCount } = useAdminOutletContext();
  const [tiendas, setTiendas] = useState<AdminTienda[]>([]);
  const [pedidos, setPedidos] = useState<AdminPedido[]>([]);
  const [historias, setHistorias] = useState<SolicitudHistoriaProducto[]>([]);
  const [suscripciones, setSuscripciones] = useState<AdminSuscripcion[]>([]);
  const [filter, setFilter] = useState<Filter>('todos');
  const [query, setQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toSuspend, setToSuspend] = useState<AdminTienda | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

  const reloadData = useCallback(async () => {
    setLoading(true);
    try {
      const [tiendasData, pedidosData, historiasData, suscripcionesData] = await Promise.all([
        adminService.getTiendas(),
        adminService.getPedidos(),
        adminService.getHistorias(),
        adminService.getSuscripciones(),
      ]);
      setTiendas(tiendasData);
      setPedidos(pedidosData);
      setHistorias(historiasData);
      setSuscripciones(suscripcionesData);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo cargar el directorio de tiendas.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const [tiendasData, pedidosData, historiasData, suscripcionesData] = await Promise.all([
          adminService.getTiendas(),
          adminService.getPedidos(),
          adminService.getHistorias(),
          adminService.getSuscripciones(),
        ]);
        if (cancelled) return;
        setTiendas(tiendasData);
        setPedidos(pedidosData);
        setHistorias(historiasData);
        setSuscripciones(suscripcionesData);
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudo cargar el directorio de tiendas.'),
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const monthSalesMap = useMemo(() => {
    const list = salesByStore(pedidos, tiendas, monthStart());
    return new Map(list.map((item) => [item.tiendaId, item]));
  }, [pedidos, tiendas]);

  const subscriptionByStore = useMemo(
    () => new Map(suscripciones.map((sub) => [sub.tiendaId, sub])),
    [suscripciones],
  );

  const pendingStoriesByVendor = useMemo(() => {
    const counts = new Map<string, number>();
    for (const historia of historias) {
      if (isPendingStory(historia.estado)) {
        counts.set(historia.vendedorId, (counts.get(historia.vendedorId) ?? 0) + 1);
      }
    }
    return counts;
  }, [historias]);

  const q = query.trim().toLowerCase();
  const filteredStores = useMemo(
    () =>
      tiendas
        .filter((tienda) => filter === 'todos' || normalizeEstado(tienda.estado) === filter)
        .filter((tienda) => {
          if (!q) return true;
          const vendedorNombre = tienda.vendedor
            ? `${tienda.vendedor.nombres} ${tienda.vendedor.apellidos}`
            : '';
          return `${tienda.nombreComercial} ${vendedorNombre} ${tienda.ruc} ${tienda.categoriaPrincipal} ${tienda.emailComercial}`
            .toLowerCase()
            .includes(q);
        }),
    [tiendas, filter, q],
  );

  const countByFilter = (id: Filter): number =>
    id === 'todos'
      ? tiendas.length
      : tiendas.filter((tienda) => normalizeEstado(tienda.estado) === id).length;

  const handleStatusChange = async (
    tienda: AdminTienda,
    estado: EstadoTienda,
    motivo?: string,
  ) => {
    setBusyId(tienda.id);
    setFeedback(null);
    try {
      const { productosPublicados, ...updated } = await adminService.updateEstadoTienda(
        tienda.id,
        estado,
        motivo,
      );
      setTiendas((prev) => prev.map((item) => (item.id === tienda.id ? updated : item)));
      const aviso = avisoCatalogo(productosPublicados, estado === 'aprobado');
      setFeedback({
        type: 'success',
        message:
          estado === 'aprobado'
            ? `Tienda “${tienda.nombreComercial}” aprobada.${aviso}`
            : `Tienda “${tienda.nombreComercial}” suspendida.${aviso}`,
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo actualizar el estado de la tienda.'),
      });
    } finally {
      setBusyId(null);
      setToSuspend(null);
    }
  };

  if (loading) {
    return <LoadingState label="Cargando tiendas registradas…" />;
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Tiendas"
        subtitle="Supervisa las tiendas comunitarias registradas, aprueba nuevas solicitudes y gestiona su estado operativo."
        action={
          <Button variant="secondary" size="sm" onClick={() => void reloadData()}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
        }
      />

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        {FILTERS.map((item) => (
          <Chip
            key={item.id}
            active={filter === item.id}
            onClick={() => setFilter(item.id)}
            count={countByFilter(item.id)}
          >
            {item.label}
          </Chip>
        ))}
      </div>

      <div className="flex items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4A6B4E] sm:max-w-md">
        <Search className="h-5 w-5 shrink-0 text-[#7C9A7F]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Busca por nombre comercial, vendedor, RUC o categoría…"
          aria-label="Buscar tiendas"
          className={inputCls}
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
            <X className="h-4 w-4 text-[#2F3A2F]/50" />
          </button>
        )}
      </div>

      {filteredStores.length > 0 ? (
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredStores.map((tienda) => {
            const estadoNorm = normalizeEstado(tienda.estado);
            const st = getStoreStatus(tienda.estado);
            const sales = monthSalesMap.get(tienda.id) ?? { orders: 0, subtotal: 0, total: 0 };
            const sub = subscriptionByStore.get(tienda.id);
            const pendingStories = pendingStoriesByVendor.get(tienda.vendedorId) ?? 0;
            const responsable = tienda.vendedor
              ? `${tienda.vendedor.nombres} ${tienda.vendedor.apellidos}`.trim()
              : tienda.emailComercial;

            return (
              <Card
                key={tienda.id}
                className="flex h-full flex-col p-5 transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="flex items-start gap-3">
                  <Avatar name={tienda.nombreComercial} className="h-12 w-12 text-lg" />
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/admin/stores/${tienda.id}`}
                      className="block truncate text-[15px] font-extrabold text-[#2F3A2F] hover:text-[#4A6B4E] hover:underline"
                    >
                      {tienda.nombreComercial}
                    </Link>
                    <p className="truncate text-xs text-[#2F3A2F]/55">{responsable}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#4A6B4E]">
                      <Store className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tienda.categoriaPrincipal || 'General'}</span>
                    </p>
                  </div>
                  <Pill tone={st.tone}>{st.label}</Pill>
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-[#F7F5EC] p-3 text-center">
                  <div>
                    <dd className="text-base font-extrabold text-[#2F3A2F]">
                      {money(sales.subtotal)}
                    </dd>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7A6B]">
                      Ventas mes
                    </dt>
                  </div>
                  <div>
                    <dd className="text-base font-extrabold text-[#2F3A2F]">{sales.orders}</dd>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7A6B]">
                      Pedidos
                    </dt>
                  </div>
                  <div>
                    <dd className="truncate font-mono text-xs font-bold leading-6 text-[#2F3A2F]">
                      {tienda.ruc ? `…${tienda.ruc.slice(-4)}` : '—'}
                    </dd>
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7A6B]">
                      RUC
                    </dt>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {sub ? (
                    <Pill tone={getSubscriptionStatus(sub.estado).tone}>
                      Suscripción {getSubscriptionStatus(sub.estado).label.toLowerCase()}
                    </Pill>
                  ) : (
                    <span className="text-[#2F3A2F]/50">Sin suscripción</span>
                  )}
                  {pendingStories > 0 && (
                    <Pill tone="amber">
                      {pendingStories} historia{pendingStories === 1 ? '' : 's'} por revisar
                    </Pill>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#2F3A2F]/10 pt-3">
                  <div className="flex items-center gap-1.5">
                    {estadoNorm !== 'aprobado' && (
                      <Button
                        size="sm"
                        disabled={busyId === tienda.id}
                        onClick={() => void handleStatusChange(tienda, 'aprobado')}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {estadoNorm === 'pendiente' ? 'Aprobar' : 'Reactivar'}
                      </Button>
                    )}
                    {estadoNorm !== 'suspendido' && (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busyId === tienda.id}
                        onClick={() => setToSuspend(tienda)}
                      >
                        <ShieldOff className="h-3.5 w-3.5" /> Suspender
                      </Button>
                    )}
                  </div>

                  <Link
                    to={`/admin/stores/${tienda.id}`}
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#4A6B4E] hover:underline"
                  >
                    Detalle <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Store}
          title="No hay tiendas con estos filtros"
          text="Prueba seleccionando otro estado o cambia el texto de búsqueda."
        />
      )}

      {toSuspend && (
        <ConfirmModal
          title={`Suspender “${toSuspend.nombreComercial}”`}
          text="La tienda pasará a estado suspendido y sus productos dejarán de mostrarse en el catálogo hasta que la reactives."
          confirmLabel="Sí, suspender"
          busy={busyId === toSuspend.id}
          reason={{ placeholder: 'Ej: reclamos reiterados por productos en mal estado.' }}
          onConfirm={(motivo) => handleStatusChange(toSuspend, 'suspendido', motivo)}
          onClose={() => setToSuspend(null)}
        />
      )}
    </div>
  );
};

export default StoresManagementPage;
