import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, CreditCard, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import {
  adminService,
  type AdminSuscripcion,
  type AdminTienda,
} from '../../services/admin.service';
import type { EstadoSuscripcion } from '../../types';
import { getStoreStatus, getSubscriptionStatus } from './components/labels';
import { StoreLink } from './components/parts';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  FeedbackBanner,
  LoadingState,
  PageHeading,
  Pill,
  SectionTitle,
  StatCard,
} from './components/ui';
import {
  daysUntil,
  extractErrorMessage,
  inputCls,
  money,
  normalizeEstado,
  prettyStamp,
} from './components/utils';

type Filter = 'todos' | EstadoSuscripcion;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todos', label: 'Todas' },
  { id: 'activa', label: 'Activas' },
  { id: 'vencida', label: 'Vencidas' },
  { id: 'cancelada', label: 'Canceladas' },
];

export const SubscriptionsPage = () => {
  const [suscripciones, setSuscripciones] = useState<AdminSuscripcion[]>([]);
  const [tiendas, setTiendas] = useState<AdminTienda[]>([]);
  const [filter, setFilter] = useState<Filter>('todos');
  const [query, setQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const reloadSubscriptions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [subsData, tiendasData] = await Promise.all([
        adminService.getSuscripciones(),
        adminService.getTiendas(),
      ]);
      setSuscripciones(subsData);
      setTiendas(tiendasData);
    } catch (err) {
      setError(extractErrorMessage(err, 'No se pudieron cargar las suscripciones.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const [subsData, tiendasData] = await Promise.all([
          adminService.getSuscripciones(),
          adminService.getTiendas(),
        ]);
        if (cancelled) return;
        setSuscripciones(subsData);
        setTiendas(tiendasData);
      } catch (err) {
        if (!cancelled) {
          setError(extractErrorMessage(err, 'No se pudieron cargar las suscripciones.'));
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

  const storeById = useMemo(
    () => new Map(tiendas.map((tienda) => [tienda.id, tienda])),
    [tiendas],
  );

  const activeCount = useMemo(
    () => suscripciones.filter((sub) => normalizeEstado(sub.estado) === 'activa').length,
    [suscripciones],
  );

  const expiringCount = useMemo(
    () =>
      suscripciones.filter((sub) => {
        if (normalizeEstado(sub.estado) !== 'activa') return false;
        const d = daysUntil(sub.fechaFin);
        return d !== null && d <= 7;
      }).length,
    [suscripciones],
  );

  const inactiveCount = useMemo(
    () =>
      suscripciones.filter((sub) => {
        const estado = normalizeEstado(sub.estado);
        return estado === 'vencida' || estado === 'cancelada';
      }).length,
    [suscripciones],
  );

  const planSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        planId: string;
        nombre: string;
        precioMensual?: number;
        limiteProductos?: number;
        comisionPorcentaje?: number;
        total: number;
        activas: number;
      }
    >();

    for (const sub of suscripciones) {
      const existing = map.get(sub.planId) ?? {
        planId: sub.planId,
        nombre: sub.plan?.nombre ?? sub.planId,
        precioMensual: sub.plan?.precioMensual,
        limiteProductos: sub.plan?.limiteProductos,
        comisionPorcentaje: sub.plan?.comisionPorcentaje,
        total: 0,
        activas: 0,
      };
      if (sub.plan?.nombre) {
        existing.nombre = sub.plan.nombre;
        existing.precioMensual ??= sub.plan.precioMensual;
        existing.limiteProductos ??= sub.plan.limiteProductos;
        existing.comisionPorcentaje ??= sub.plan.comisionPorcentaje;
      }
      existing.total += 1;
      if (normalizeEstado(sub.estado) === 'activa') {
        existing.activas += 1;
      }
      map.set(sub.planId, existing);
    }

    return Array.from(map.values()).sort((a, b) => b.activas - a.activas);
  }, [suscripciones]);

  const q = query.trim().toLowerCase();
  const filteredSubscriptions = useMemo(
    () =>
      suscripciones
        .filter((sub) => filter === 'todos' || normalizeEstado(sub.estado) === filter)
        .filter((sub) => {
          if (!q) return true;
          const storeName =
            sub.tienda?.nombreComercial ?? storeById.get(sub.tiendaId)?.nombreComercial ?? '';
          const planName = sub.plan?.nombre ?? sub.planId;
          return `${storeName} ${planName} ${sub.estado}`.toLowerCase().includes(q);
        })
        .sort((a, b) => {
          const da = daysUntil(a.fechaFin) ?? Number.MAX_SAFE_INTEGER;
          const db = daysUntil(b.fechaFin) ?? Number.MAX_SAFE_INTEGER;
          return da - db;
        }),
    [suscripciones, filter, q, storeById],
  );

  if (loading) {
    return <LoadingState label="Cargando planes y suscripciones…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Planes y suscripciones"
        subtitle="Supervisa la vigencia de las suscripciones comerciales y los planes asignados a cada tienda."
        action={
          <Button variant="secondary" size="sm" onClick={() => void reloadSubscriptions()}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
        }
      />

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError('')} />}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon={CreditCard} label="Suscripciones" value={suscripciones.length} hint="Registradas en total" />
        <StatCard icon={ShieldCheck} label="Activas" value={activeCount} hint="Operando con plan vigente" />
        <StatCard
          icon={CalendarClock}
          label="Por vencer (≤ 7d)"
          value={expiringCount}
          hint="Requieren seguimiento"
          accent={expiringCount > 0}
        />
        <StatCard icon={CreditCard} label="Vencidas / canceladas" value={inactiveCount} hint="Sin vigencia actual" />
      </div>

      {planSummaries.length > 0 && (
        <div className="grid gap-4 sm:gap-5 md:grid-cols-3">
          {planSummaries.map((plan) => (
            <Card key={plan.planId} className="flex flex-col p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-extrabold text-[#2F3A2F]">{plan.nombre}</p>
                  <p className="text-xs text-[#2F3A2F]/55">
                    {plan.activas} activa{plan.activas === 1 ? '' : 's'} · {plan.total} en total
                  </p>
                </div>
                <Pill tone={plan.activas > 0 ? 'green' : 'gray'}>
                  {plan.activas > 0 ? 'En uso' : 'Sin activas'}
                </Pill>
              </div>
              {plan.precioMensual !== undefined ? (
                <p className="mt-4 text-3xl font-extrabold text-[#4A6B4E]">
                  {money(plan.precioMensual)}
                  <span className="text-sm font-medium text-[#2F3A2F]/45"> / mes</span>
                </p>
              ) : (
                <p className="mt-4 font-mono text-xs text-[#6B7A6B]">ID: {plan.planId}</p>
              )}
              {(plan.limiteProductos !== undefined || plan.comisionPorcentaje !== undefined) && (
                <ul className="mt-3 space-y-1.5 text-sm text-[#2F3A2F]/70">
                  {plan.limiteProductos !== undefined && (
                    <li>
                      Hasta <b className="text-[#2F3A2F]">{plan.limiteProductos}</b> publicaciones
                    </li>
                  )}
                  {plan.comisionPorcentaje !== undefined && (
                    <li>
                      Comisión del <b className="text-[#2F3A2F]">{plan.comisionPorcentaje}%</b>
                    </li>
                  )}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      <div className="space-y-4">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
          {FILTERS.map((item) => (
            <Chip
              key={item.id}
              active={filter === item.id}
              onClick={() => setFilter(item.id)}
              count={
                item.id === 'todos'
                  ? suscripciones.length
                  : suscripciones.filter((s) => normalizeEstado(s.estado) === item.id).length
              }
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
            placeholder="Busca por tienda o plan…"
            aria-label="Buscar suscripciones"
            className={inputCls}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
              <X className="h-4 w-4 text-[#2F3A2F]/50" />
            </button>
          )}
        </div>
      </div>

      {filteredSubscriptions.length > 0 ? (
        <Card className="p-5 sm:p-6">
          <SectionTitle>Suscripciones de tiendas</SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-[#6B7A6B]">
                <tr>
                  <th className="pb-3 pr-3">Tienda</th>
                  <th className="pb-3 pr-3">Estado tienda</th>
                  <th className="pb-3 pr-3">Plan</th>
                  <th className="pb-3 pr-3">Suscripción</th>
                  <th className="pb-3 pr-3">Inicio</th>
                  <th className="pb-3 text-right">Vigencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2F3A2F]/10">
                {filteredSubscriptions.map((sub) => {
                  const store = sub.tienda ?? storeById.get(sub.tiendaId);
                  const storeMeta = store ? getStoreStatus(store.estado) : null;
                  const subMeta = getSubscriptionStatus(sub.estado);
                  const remaining = daysUntil(sub.fechaFin);

                  return (
                    <tr key={sub.id}>
                      <td className="py-3 pr-3">
                        {store ? (
                          <StoreLink id={store.id} name={store.nombreComercial} />
                        ) : (
                          <span className="font-mono text-xs text-[#2F3A2F]/70">{sub.tiendaId}</span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {storeMeta ? (
                          <Pill tone={storeMeta.tone}>{storeMeta.label}</Pill>
                        ) : (
                          <span className="text-xs text-[#2F3A2F]/45">—</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 font-medium text-[#2F3A2F]">
                        {sub.plan?.nombre ? (
                          <span>{sub.plan.nombre}</span>
                        ) : (
                          <span className="font-mono text-xs text-[#6B7A6B]">
                            {sub.plan?.nombre ?? sub.planId}
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        <Pill tone={subMeta.tone}>{subMeta.label}</Pill>
                      </td>
                      <td className="py-3 pr-3 text-xs text-[#2F3A2F]/65">
                        {prettyStamp(sub.fechaInicio)}
                      </td>
                      <td className="py-3 text-right">
                        {remaining !== null ? (
                          <Pill
                            tone={remaining < 0 ? 'red' : remaining <= 7 ? 'amber' : 'green'}
                            icon={CalendarClock}
                          >
                            {remaining < 0
                              ? `Venció hace ${-remaining} d`
                              : remaining === 0
                                ? 'Vence hoy'
                                : `${remaining} días`}
                          </Pill>
                        ) : (
                          <span className="text-xs text-[#2F3A2F]/60">
                            {prettyStamp(sub.fechaFin)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <EmptyState
          icon={CreditCard}
          title="No hay suscripciones registradas"
          text="Cuando se asignen planes a las tiendas comunitarias aparecerán en esta tabla."
        />
      )}
    </div>
  );
};

export default SubscriptionsPage;
