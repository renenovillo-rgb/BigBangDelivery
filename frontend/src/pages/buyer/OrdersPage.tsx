import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Banknote,
  CreditCard,
  Camera,
  Check,
  Clock,
  Landmark,
  Loader2,
  Package,
  RefreshCw,
  ShoppingBasket,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { EstadoPedido, EventoHistorialPedido } from '../../types';
import { pedidosApi } from './services/pedidosApi';
import type { PedidoApi } from './services/pedidosApi';
import { ESTADO_A_STATUS, STATUS_STYLES, money } from './buyerFormat';
import { BuyerContainer } from './buyerUi';
import { PAGO_ESTADO } from '../../components/pagos';
import { TONES } from '../../components/utils';
import { MisSolicitudesServicio } from './MisSolicitudesServicio';

type OrderFilter = 'todos' | 'activos' | 'entregados' | 'cancelados';

const TRACKING_STEPS: { id: EstadoPedido; label: string }[] = [
  { id: 'PENDIENTE', label: 'Recibido' },
  { id: 'CONFIRMADO', label: 'Confirmado' },
  { id: 'EN_PREPARACION', label: 'En preparación' },
  { id: 'LISTO', label: 'Listo' },
  { id: 'COMPLETADO', label: 'Entregado' },
];

const EVENT_LABELS: Record<EstadoPedido, string> = {
  PENDIENTE: 'Pedido recibido',
  CONFIRMADO: 'Confirmado por la tienda',
  EN_PREPARACION: 'En preparación',
  LISTO: 'Listo para entrega',
  COMPLETADO: 'Pedido entregado',
  CANCELADO: 'Pedido cancelado',
};

const ACTOR_LABELS: Record<EventoHistorialPedido['actor'], string> = {
  comprador: 'Comprador',
  vendedor: 'Tienda',
  admin: 'Administración',
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

const formatTime = (date: Date): string =>
  date.toLocaleTimeString('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

const formatDateTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-EC', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

interface EvidenceLightboxState {
  numeroPedido: string;
  tiendaNombre: string;
  evidenciaUrl: string;
  fecha: string;
  nota?: string;
}

const OrderTrackingTimeline = ({
  pedido,
  onOpenEvidence,
}: {
  pedido: PedidoApi;
  onOpenEvidence: (evidence: EvidenceLightboxState) => void;
}) => {
  const events: EventoHistorialPedido[] =
    pedido.historialEstados && pedido.historialEstados.length > 0
      ? pedido.historialEstados
      : [
          {
            estado: pedido.estadoPedido,
            fecha: pedido.fechaCreacion,
            actor: pedido.canceladoPor ?? 'comprador',
            nota: pedido.motivoCancelacion ?? pedido.notas ?? undefined,
          },
        ];

  const currentIdx = TRACKING_STEPS.findIndex((s) => s.id === pedido.estadoPedido);
  const deliveryEvent = [...events].reverse().find((ev) => Boolean(ev.evidenciaUrl));

  return (
    <div className="mt-4 rounded-2xl bg-[#F7F3E8]/80 p-4 ring-1 ring-[#2F3A2F]/5">
      {/* Barra visual estilo Mercado Libre */}
      {pedido.estadoPedido !== 'CANCELADO' && (
        <ol className="mb-4 flex items-center" aria-label="Seguimiento del pedido">
          {TRACKING_STEPS.map((step, i) => {
            const done = i <= currentIdx;
            const completedBefore = i < currentIdx;
            return (
              <li key={step.id} className="flex flex-1 items-center last:flex-none">
                <div className="flex flex-col items-center gap-1">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition ${
                      done
                        ? 'bg-[#4F6F52] text-[#F7F3E8] shadow-sm'
                        : 'bg-[#FFFFFF] text-[#2F3A2F]/35 ring-1 ring-black/10'
                    }`}
                  >
                    {completedBefore || step.id === 'COMPLETADO' && done ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span
                    className={`hidden text-[10px] font-semibold sm:block ${
                      done ? 'text-[#4F6F52]' : 'text-[#2F3A2F]/40'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {i < TRACKING_STEPS.length - 1 && (
                  <div
                    className={`mx-1 h-1 flex-1 rounded-full sm:mb-4 ${
                      completedBefore ? 'bg-[#4F6F52]' : 'bg-[#2F3A2F]/12'
                    }`}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* Eventos registrados paso a paso */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <ol className="relative ml-2 space-y-2.5 border-l-2 border-[#4F6F52]/25 pl-4">
          {events.map((ev, idx) => {
            const isLast = idx === events.length - 1;
            const isCancelled = ev.estado === 'CANCELADO';
            return (
              <li key={`${ev.estado}-${ev.fecha}-${idx}`} className="relative text-xs">
                <span
                  className={`absolute -left-[1.3125rem] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-[#F7F3E8] ${
                    isCancelled
                      ? 'bg-[#B4533C]'
                      : isLast
                        ? 'bg-[#4F6F52]'
                        : 'bg-[#86A789]'
                  }`}
                />
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-bold text-[#2F3A2F]">{EVENT_LABELS[ev.estado]}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#6B7A6B]">
                    <Clock className="h-3 w-3" />
                    {formatDateTime(ev.fecha)} · {ACTOR_LABELS[ev.actor]}
                  </span>
                </div>
                {ev.nota && (
                  <p className="mt-0.5 text-[#2F3A2F]/75">
                    Nota: <span className="italic">“{ev.nota}”</span>
                  </p>
                )}
              </li>
            );
          })}
        </ol>

        {deliveryEvent?.evidenciaUrl && (
          <button
            type="button"
            onClick={() =>
              onOpenEvidence({
                numeroPedido: pedido.numeroPedido,
                tiendaNombre: pedido.tienda?.nombreComercial ?? 'Tienda',
                evidenciaUrl: deliveryEvent.evidenciaUrl!,
                fecha: deliveryEvent.fecha,
                nota: deliveryEvent.nota,
              })
            }
            className="group flex shrink-0 items-center gap-3 self-start rounded-2xl bg-[#FFFFFF] p-2.5 text-left shadow-sm ring-1 ring-[#4F6F52]/20 transition hover:bg-[#DCE8D2]/50"
          >
            <img
              src={deliveryEvent.evidenciaUrl}
              alt={`Evidencia de entrega del pedido ${pedido.numeroPedido}`}
              className="h-12 w-12 rounded-xl object-cover ring-1 ring-black/10"
            />
            <div className="pr-1">
              <span className="flex items-center gap-1 text-xs font-bold text-[#4F6F52] group-hover:underline">
                <Camera className="h-3.5 w-3.5" />
                Ver foto de entrega
              </span>
              <span className="block text-[11px] text-[#6B7A6B]">Evidencia verificada</span>
            </div>
          </button>
        )}
      </div>
    </div>
  );
};

export const OrdersPage = () => {
  const { token, usuario } = useAuth();
  const isBuyerSession = Boolean(token && usuario?.rol === 'comprador');
  // ?vista=servicios muestra las solicitudes de servicio (p. ej. tras enviar una).
  const [searchParams, setSearchParams] = useSearchParams();
  const vista = searchParams.get('vista') === 'servicios' ? 'servicios' : 'productos';

  const [orders, setOrders] = useState<PedidoApi[] | null>(null);
  const [filter, setFilter] = useState<OrderFilter>('todos');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [evidenceModal, setEvidenceModal] = useState<EvidenceLightboxState | null>(null);

  const loadOrders = useCallback(async (authToken: string) => {
    setRefreshing(true);
    setError(null);
    try {
      const [lista] = await Promise.all([pedidosApi.listar(authToken), delay(450)]);
      setOrders(lista);
      setLastUpdated(new Date());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar tus pedidos.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isBuyerSession || !token) return;
    let cancelled = false;
    pedidosApi
      .listar(token)
      .then((lista) => {
        if (!cancelled) {
          setOrders(lista);
          setLastUpdated(new Date());
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'No se pudieron cargar tus pedidos.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isBuyerSession, token]);

  useEffect(() => {
    if (!evidenceModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEvidenceModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [evidenceModal]);

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await pedidosApi.cancelar(token, orderId, cancelReason.trim() || undefined);
      setOrders((prev) => prev?.map((item) => (item.id === orderId ? updated : item)) ?? null);
      setConfirmCancelId(null);
      setCancelReason('');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'No se pudo cancelar el pedido.');
    } finally {
      setCancelling(false);
    }
  };

  if (!isBuyerSession) {
    return (
      <BuyerContainer className="pt-8">
        <div className="mx-auto max-w-lg rounded-3xl bg-[#FFFFFF] p-10 text-center shadow-sm ring-1 ring-black/5">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#DCE8D2] text-[#4F6F52]">
            <UserRound className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold text-[#2F3A2F]">Mis compras</h1>
          <p className="mt-2 text-sm text-[#2F3A2F]/65">
            Inicia sesión con tu cuenta de comprador para ver el historial y seguimiento de tus
            pedidos.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/login"
              className="rounded-2xl bg-[#4F6F52] px-6 py-3 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
            >
              Iniciar sesión
            </Link>
            <Link
              to="/catalogo"
              className="rounded-2xl bg-[#F7F3E8] px-6 py-3 text-sm font-bold text-[#2F3A2F] ring-1 ring-black/10"
            >
              Explorar catálogo
            </Link>
          </div>
        </div>
      </BuyerContainer>
    );
  }

  const filtered = (orders ?? []).filter((o) => {
    if (filter === 'activos') {
      return o.estadoPedido !== 'COMPLETADO' && o.estadoPedido !== 'CANCELADO';
    }
    if (filter === 'entregados') return o.estadoPedido === 'COMPLETADO';
    if (filter === 'cancelados') return o.estadoPedido === 'CANCELADO';
    return true;
  });

  const filters: { id: OrderFilter; label: string }[] = [
    { id: 'todos', label: 'Todos' },
    { id: 'activos', label: 'En curso' },
    { id: 'entregados', label: 'Entregados' },
    { id: 'cancelados', label: 'Cancelados' },
  ];

  return (
    <BuyerContainer className="pt-6 sm:pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#2F3A2F] sm:text-3xl">Mis compras</h1>
          <p className="mt-1 text-sm text-[#2F3A2F]/60">
            {vista === 'servicios'
              ? 'Tus solicitudes de servicio y la respuesta de cada prestador.'
              : 'Seguimiento en tiempo real de tus pedidos y comprobante fotográfico de entrega.'}
          </p>
        </div>
        {vista === 'productos' && (
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <button
            type="button"
            disabled={refreshing || !token}
            onClick={() => token && void loadOrders(token)}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#FFFFFF] px-4 py-2.5 text-xs font-bold text-[#2F3A2F] shadow-sm ring-1 ring-black/5 transition hover:bg-[#DCE8D2]/50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 text-[#4F6F52] ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Actualizando...' : 'Actualizar'}
          </button>
          {lastUpdated && (
            <span className="text-[11px] font-medium text-[#6B7A6B]">
              Última actualización: {formatTime(lastUpdated)}
            </span>
          )}
        </div>
        )}
      </div>

      <div role="tablist" aria-label="Tipo de compra" className="mt-5 inline-flex rounded-2xl bg-[#FFFFFF] p-1 shadow-sm ring-1 ring-black/5">
        {(['productos', 'servicios'] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={vista === v}
            onClick={() => setSearchParams(v === 'servicios' ? { vista: v } : {}, { replace: true })}
            className={`rounded-xl px-5 py-2 text-sm font-bold transition ${
              vista === v ? 'bg-[#4F6F52] text-[#F7F3E8]' : 'text-[#2F3A2F]/70 hover:bg-[#DCE8D2]/50'
            }`}
          >
            {v === 'productos' ? 'Productos' : 'Servicios'}
          </button>
        ))}
      </div>

      {vista === 'servicios' && token ? (
        <MisSolicitudesServicio token={token} />
      ) : (
      <>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-2xl bg-[#F2D9D0] px-4 py-3 text-sm font-medium text-[#9A3F2A]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            type="button"
            key={f.id}
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              filter === f.id
                ? 'bg-[#2F3A2F] text-[#F7F3E8]'
                : 'bg-[#FFFFFF] text-[#2F3A2F]/70 ring-1 ring-black/5 hover:bg-[#DCE8D2]/50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-4">
        {orders === null && !error ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-3xl bg-[#FFFFFF] p-10 text-sm text-[#2F3A2F]/60"
          >
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando tus pedidos…
          </div>
        ) : filtered.length > 0 ? (
          filtered.map((pedido) => {
            const statusLabel = ESTADO_A_STATUS[pedido.estadoPedido];
            const cancelable = pedido.estadoPedido === 'PENDIENTE';
            const dateStr = new Date(pedido.fechaCreacion).toLocaleDateString('es-EC', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            });
            const quienCancelo =
              pedido.canceladoPor === 'comprador'
                ? 'Lo cancelaste'
                : pedido.canceladoPor === 'admin'
                  ? 'Administración lo canceló'
                  : 'La tienda lo canceló';

            const reasonText = pedido.motivoCancelacion
              ? `${quienCancelo}: ${pedido.motivoCancelacion}`
              : pedido.estadoPedido === 'CANCELADO'
                ? `${quienCancelo}.`
                : null;

            return (
              <article
                key={pedido.id}
                className="rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3.5">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#DCE8D2] text-[#4F6F52]">
                      <Package className="h-6 w-6" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono text-sm font-bold text-[#4F6F52]">
                          #{pedido.numeroPedido}
                        </span>
                        <span className="text-xs text-[#2F3A2F]/55">{dateStr}</span>
                        {pedido.tienda && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F3A2F]/75">
                            <Store className="h-3.5 w-3.5 text-[#4F6F52]" />
                            {pedido.tienda.nombreComercial}
                          </span>
                        )}
                      </div>

                      <ul className="mt-2 space-y-1 text-sm text-[#2F3A2F]/85">
                        {pedido.items.map((item) => (
                          <li key={item.id}>
                            <b>{item.cantidad} ×</b> {item.nombreProducto}{' '}
                            <span className="text-xs text-[#2F3A2F]/50">
                              ({money(item.precioUnitario)} c/u)
                            </span>
                          </li>
                        ))}
                      </ul>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#2F3A2F]/55">
                        <span className="inline-flex items-center gap-1">
                          {pedido.medioPago === 'transferencia' ? (
                            <Landmark className="h-3.5 w-3.5 text-[#4F6F52]" />
                          ) : pedido.medioPago === 'tarjeta' ? (
                            <CreditCard className="h-3.5 w-3.5 text-[#4F6F52]" />
                          ) : (
                            <Banknote className="h-3.5 w-3.5 text-[#4F6F52]" />
                          )}
                          {pedido.medioPago === 'transferencia'
                            ? 'Transferencia directa'
                            : pedido.medioPago === 'tarjeta'
                              ? 'Tarjeta (modo prueba)'
                              : 'Efectivo contra entrega'}
                        </span>
                        {pedido.pago && (
                          <span
                            title={PAGO_ESTADO[pedido.pago.estado].ayuda}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TONES[PAGO_ESTADO[pedido.pago.estado].tone]}`}
                          >
                            {PAGO_ESTADO[pedido.pago.estado].label}
                          </span>
                        )}
                        <span>Entrega: {pedido.direccionEntrega}</span>
                      </div>

                      {reasonText && (
                        <p className="mt-2 text-xs font-medium text-[#9A3F2A]">{reasonText}</p>
                      )}

                      {cancelable && (
                        <div className="mt-3">
                          {confirmCancelId === pedido.id ? (
                            <div className="space-y-2 rounded-2xl bg-[#F7F3E8] p-3">
                              <p className="text-xs font-semibold text-[#2F3A2F]">
                                ¿Seguro que deseas cancelar el pedido #{pedido.numeroPedido}?
                              </p>
                              <input
                                type="text"
                                value={cancelReason}
                                onChange={(e) => setCancelReason(e.target.value)}
                                placeholder="Motivo (opcional)"
                                className="w-full rounded-xl bg-[#FFFFFF] px-3 py-2 text-xs text-[#2F3A2F] outline-none ring-1 ring-black/10 focus:ring-2 focus:ring-[#4F6F52]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={cancelling}
                                  onClick={() => void handleCancelOrder(pedido.id)}
                                  className="rounded-xl bg-[#F2D9D0] px-3.5 py-1.5 text-xs font-bold text-[#9A3F2A] disabled:opacity-50"
                                >
                                  {cancelling ? 'Cancelando…' : 'Sí, cancelar pedido'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmCancelId(null);
                                    setCancelReason('');
                                  }}
                                  className="rounded-xl px-3 py-1.5 text-xs font-semibold text-[#4F6F52]"
                                >
                                  No, mantener
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmCancelId(pedido.id);
                                setCancelReason('');
                              }}
                              className="text-xs font-bold text-[#9A3F2A] underline-offset-2 hover:underline"
                            >
                              Cancelar pedido
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-[#2F3A2F]/10 pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                    <span className="text-xl font-extrabold text-[#2F3A2F]">
                      {money(pedido.total)}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[statusLabel]}`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                </div>

                {/* Línea de tiempo y foto de evidencia */}
                <OrderTrackingTimeline
                  pedido={pedido}
                  onOpenEvidence={(ev) => setEvidenceModal(ev)}
                />
              </article>
            );
          })
        ) : (
          <div className="flex flex-col items-center rounded-3xl bg-[#FFFFFF] p-10 text-center ring-1 ring-black/5">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#DCE8D2] text-[#4F6F52]">
              <ShoppingBasket className="h-6 w-6" />
            </span>
            <p className="mt-3 text-base font-extrabold text-[#2F3A2F]">
              {filter === 'todos'
                ? 'Aún no has realizado pedidos'
                : 'No tienes pedidos en esta categoría'}
            </p>
            <p className="mt-1 text-sm text-[#2F3A2F]/60">
              Explora nuestros productos locales y haz tu primera compra sostenible.
            </p>
            <Link
              to="/catalogo"
              className="mt-5 rounded-2xl bg-[#4F6F52] px-5 py-2.5 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
            >
              Ir al catálogo
            </Link>
          </div>
        )}
      </div>

      </>
      )}

      {/* Modal de foto de evidencia de entrega */}
      {evidenceModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Evidencia de entrega del pedido ${evidenceModal.numeroPedido}`}
          onClick={() => setEvidenceModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2F3A2F]/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-[2rem] bg-[#F7F3E8] shadow-2xl ring-1 ring-white/20"
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#4F6F52]">
                  Evidencia de entrega · #{evidenceModal.numeroPedido}
                </p>
                <h2 className="text-base font-extrabold text-[#2F3A2F]">
                  {evidenceModal.tiendaNombre}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEvidenceModal(null)}
                aria-label="Cerrar evidencia"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="bg-[#2F3A2F]/10 px-6 py-3">
              <img
                src={evidenceModal.evidenciaUrl}
                alt={`Foto de entrega del pedido ${evidenceModal.numeroPedido}`}
                className="mx-auto max-h-[60vh] w-auto rounded-2xl object-contain shadow-md"
              />
            </div>

            <div className="space-y-1 px-6 py-4 text-xs text-[#2F3A2F]/75">
              <p>
                <b>Registrado el:</b> {formatDateTime(evidenceModal.fecha)}
              </p>
              {evidenceModal.nota && (
                <p>
                  <b>Observación del vendedor:</b> “{evidenceModal.nota}”
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </BuyerContainer>
  );
};

export default OrdersPage;
