import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  FileText,
  MapPin,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  Store,
  X,
} from 'lucide-react';
import {
  adminService,
  type AdminPedido,
  type AdminTienda,
} from '../../services/admin.service';
import {
  getOrderStatus,
  getPaymentMethodLabel,
  getPaymentStatus,
  type NormalizedOrderStatus,
} from './components/labels';
import { StoreLink } from './components/parts';
import { isCancelledOrder, isPendingOrder } from './components/stats';
import {
  Button,
  Card,
  Chip,
  ConfirmModal,
  EmptyState,
  FeedbackBanner,
  LoadingState,
  Modal,
  PageHeading,
  Pill,
  StatCard,
} from './components/ui';
import {
  extractErrorMessage,
  inputCls,
  money,
  normalizeEstado,
  prettyStamp,
} from './components/utils';

type Filter = 'todos' | NormalizedOrderStatus;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'pendiente', label: 'Pendientes' },
  { id: 'confirmado', label: 'Confirmados' },
  { id: 'en_preparacion', label: 'En preparación' },
  { id: 'listo', label: 'Listos' },
  { id: 'completado', label: 'Completados' },
  { id: 'cancelado', label: 'Cancelados' },
];

export const OrdersPage = () => {
  const [pedidos, setPedidos] = useState<AdminPedido[]>([]);
  const [tiendas, setTiendas] = useState<AdminTienda[]>([]);
  const [filter, setFilter] = useState<Filter>('todos');
  const [storeId, setStoreId] = useState<string>('');
  const [query, setQuery] = useState<string>('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AdminPedido | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

  const reloadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const [pedidosData, tiendasData] = await Promise.all([
        adminService.getPedidos(),
        adminService.getTiendas(),
      ]);
      setPedidos(pedidosData);
      setTiendas(tiendasData);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudieron cargar los pedidos.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const [pedidosData, tiendasData] = await Promise.all([
          adminService.getPedidos(),
          adminService.getTiendas(),
        ]);
        if (cancelled) return;
        setPedidos(pedidosData);
        setTiendas(tiendasData);
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudieron cargar los pedidos.'),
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

  const storeById = useMemo(
    () => new Map(tiendas.map((tienda) => [tienda.id, tienda])),
    [tiendas],
  );

  const detail = useMemo(
    () => pedidos.find((order) => order.id === detailId) ?? null,
    [pedidos, detailId],
  );

  const q = query.trim().toLowerCase();
  const filteredOrders = useMemo(
    () =>
      pedidos
        .filter((order) => filter === 'todos' || normalizeEstado(order.estadoPedido) === filter)
        .filter((order) => !storeId || order.tiendaId === storeId)
        .filter((order) => {
          if (!q) return true;
          const storeName =
            order.tienda?.nombreComercial ?? storeById.get(order.tiendaId)?.nombreComercial ?? '';
          return `${order.numeroPedido} ${order.nombreCliente} ${storeName}`
            .toLowerCase()
            .includes(q);
        })
        .sort((a, b) => (b.fechaCreacion || '').localeCompare(a.fechaCreacion || '')),
    [pedidos, filter, storeId, q, storeById],
  );

  const pendingCount = useMemo(() => pedidos.filter(isPendingOrder).length, [pedidos]);
  const cancelledCount = useMemo(() => pedidos.filter(isCancelledOrder).length, [pedidos]);
  const activeVolume = useMemo(
    () =>
      pedidos
        .filter((order) => !isCancelledOrder(order))
        .reduce((acc, order) => acc + Number(order.total || 0), 0),
    [pedidos],
  );

  const countByFilter = (id: Filter): number =>
    id === 'todos'
      ? pedidos.length
      : pedidos.filter((order) => normalizeEstado(order.estadoPedido) === id).length;

  const canCancelOrder = (order: AdminPedido): boolean => {
    const estado = normalizeEstado(order.estadoPedido);
    return estado !== 'cancelado' && estado !== 'completado';
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await adminService.cancelarPedido(cancelTarget.id);
      setPedidos((prev) =>
        prev.map((item) =>
          item.id === cancelTarget.id
            ? {
                ...item,
                estadoPedido: result.pedido.estadoPedido,
                estadoPago: result.pedido.estadoPago,
              }
            : item,
        ),
      );
      setFeedback({
        type: 'success',
        message: result.requiereReembolso
          ? `${result.message}. Nota: el pedido figura como pagado y requiere gestionar reembolso.`
          : result.message,
      });
      setCancelTarget(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo cancelar el pedido.'),
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <LoadingState label="Cargando pedidos de la plataforma…" />;
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Pedidos"
        subtitle="Supervisa los pedidos de toda la plataforma, revisa su desglose financiero y gestiona cancelaciones administrativas."
        action={
          <Button variant="secondary" size="sm" onClick={() => void reloadOrders()}>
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

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon={Receipt} label="Total pedidos" value={pedidos.length} hint="Histórico registrado" />
        <StatCard
          icon={Receipt}
          label="Pendientes"
          value={pendingCount}
          hint="Esperan confirmación"
          accent={pendingCount > 0}
        />
        <StatCard
          icon={Receipt}
          label="Volumen activo"
          value={money(activeVolume)}
          hint="Con IVA (excl. cancelados)"
        />
        <StatCard
          icon={Ban}
          label="Cancelados"
          value={cancelledCount}
          hint={`${pedidos.length ? Math.round((cancelledCount / pedidos.length) * 100) : 0}% del total`}
        />
      </div>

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

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4A6B4E] sm:max-w-md">
          <Search className="h-5 w-5 shrink-0 text-[#7C9A7F]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca por N° de pedido, cliente o tienda…"
            aria-label="Buscar pedidos"
            className={inputCls}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
              <X className="h-4 w-4 text-[#2F3A2F]/50" />
            </button>
          )}
        </div>

        <select
          value={storeId}
          onChange={(e) => setStoreId(e.target.value)}
          aria-label="Filtrar por tienda"
          className="rounded-2xl bg-[#FFFFFF] px-4 py-3 text-[15px] text-[#2F3A2F] outline-none ring-1 ring-[#2F3A2F]/10 focus:ring-2 focus:ring-[#4A6B4E] sm:w-64"
        >
          <option value="">Todas las tiendas</option>
          {tiendas.map((tienda) => (
            <option key={tienda.id} value={tienda.id}>
              {tienda.nombreComercial}
            </option>
          ))}
        </select>
      </div>

      {filteredOrders.length > 0 ? (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const orderSt = getOrderStatus(order.estadoPedido);
            const paySt = getPaymentStatus(order.estadoPago);
            const store = order.tienda ?? storeById.get(order.tiendaId);
            const buyerDisplay = order.comprador
              ? `${order.comprador.nombres} ${order.comprador.apellidos}`.trim()
              : order.nombreCliente;

            return (
              <Card
                key={order.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#D9E7D6] text-[#4A6B4E]">
                  <Receipt className="h-6 w-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-sm font-bold text-[#4A6B4E]">
                      #{order.numeroPedido}
                    </span>
                    <span className="text-xs text-[#2F3A2F]/50">
                      {prettyStamp(order.fechaCreacion)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#2F3A2F]/80">
                    {buyerDisplay} →{' '}
                    {store ? (
                      <StoreLink id={store.id} name={store.nombreComercial} />
                    ) : (
                      <span className="font-semibold">{order.tiendaId}</span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-[#2F3A2F]/55">
                    {getPaymentMethodLabel(order.medioPago)} · {paySt.label}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                  <span className="text-lg font-extrabold text-[#2F3A2F]">
                    {money(order.total)}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Pill tone={orderSt.tone}>{orderSt.label}</Pill>
                    <Pill tone={paySt.tone}>{paySt.label}</Pill>
                  </div>
                </div>

                <Button variant="ghost" size="sm" onClick={() => setDetailId(order.id)}>
                  Ver detalle
                </Button>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Receipt}
          title="No hay pedidos con estos filtros"
          text="Prueba seleccionando otro estado, tienda o término de búsqueda."
        />
      )}

      {detail && (
        <Modal
          wide
          onClose={() => setDetailId(null)}
          title={`Pedido #${detail.numeroPedido}`}
          subtitle={`${prettyStamp(detail.fechaCreacion)} · ${getPaymentMethodLabel(detail.medioPago)}`}
          footer={
            <>
              {canCancelOrder(detail) && (
                <Button
                  variant="danger"
                  onClick={() => {
                    setDetailId(null);
                    setCancelTarget(detail);
                  }}
                >
                  <Ban className="h-4 w-4" /> Cancelar pedido
                </Button>
              )}
              <Button variant="secondary" onClick={() => setDetailId(null)}>
                Cerrar
              </Button>
            </>
          }
        >
          <div className="space-y-4 pb-2">
            <div className="flex flex-wrap gap-2">
              <Pill tone={getOrderStatus(detail.estadoPedido).tone}>
                {getOrderStatus(detail.estadoPedido).label}
              </Pill>
              <Pill tone={getPaymentStatus(detail.estadoPago).tone}>
                {getPaymentStatus(detail.estadoPago).label}
              </Pill>
              {detail.numeroFactura && (
                <Pill tone="gray" icon={FileText}>
                  Factura {detail.numeroFactura}
                </Pill>
              )}
            </div>

            {detail.motivoCancelacion && (
              <p className="rounded-2xl bg-[#F2D9D0]/70 p-3.5 text-sm text-[#7A3322]">
                <b>Motivo de cancelación:</b> {detail.motivoCancelacion}
              </p>
            )}

            <div className="space-y-2 rounded-2xl bg-[#FFFFFF] p-4 text-sm ring-1 ring-black/5">
              <p className="font-bold text-[#2F3A2F]">{detail.nombreCliente}</p>
              <p className="flex items-center gap-2 text-[#2F3A2F]/70">
                <Store className="h-4 w-4 text-[#7C9A7F]" />
                {detail.tienda?.nombreComercial ??
                  storeById.get(detail.tiendaId)?.nombreComercial ??
                  detail.tiendaId}
              </p>
              {detail.identificacionCliente && (
                <p className="flex items-center gap-2 text-[#2F3A2F]/70">
                  <FileText className="h-4 w-4 text-[#7C9A7F]" /> {detail.identificacionCliente}
                </p>
              )}
              {detail.direccionEntrega && (
                <p className="flex items-start gap-2 text-[#2F3A2F]/70">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#7C9A7F]" />{' '}
                  {detail.direccionEntrega}
                </p>
              )}
              {detail.telefonoCliente && (
                <p className="flex items-center gap-2 text-[#2F3A2F]/70">
                  <Phone className="h-4 w-4 text-[#7C9A7F]" /> {detail.telefonoCliente}
                </p>
              )}
            </div>

            {detail.items && detail.items.length > 0 && (
              <ul className="divide-y divide-[#2F3A2F]/10 overflow-hidden rounded-2xl bg-[#FFFFFF] ring-1 ring-black/5">
                {detail.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <span>
                      <b>{item.cantidad}×</b> {item.nombreProducto}
                    </span>
                    <span className="font-semibold">{money(item.subtotal)}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-1.5 rounded-2xl bg-[#FFFFFF] p-4 text-sm ring-1 ring-black/5">
              <div className="flex justify-between text-[#2F3A2F]/70">
                <span>Subtotal</span>
                <span>{money(detail.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#2F3A2F]/70">
                <span>IVA</span>
                <span>{money(detail.montoIva)}</span>
              </div>
              {Number(detail.costoEnvio) > 0 && (
                <div className="flex justify-between text-[#2F3A2F]/70">
                  <span>Envío</span>
                  <span>{money(detail.costoEnvio)}</span>
                </div>
              )}
              {Number(detail.descuento) > 0 && (
                <div className="flex justify-between text-[#4A6B4E]">
                  <span>Descuento</span>
                  <span>-{money(detail.descuento)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-[#2F3A2F]/10 pt-2 text-base font-extrabold text-[#2F3A2F]">
                <span>Total</span>
                <span>{money(detail.total)}</span>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {cancelTarget && (
        <ConfirmModal
          title={`Cancelar pedido #${cancelTarget.numeroPedido}`}
          text={
            ['confirmado', 'en_preparacion', 'listo'].includes(
              normalizeEstado(cancelTarget.estadoPedido),
            )
              ? 'El pedido pasará a estado cancelado, se repondrá el stock automáticamente y, si ya tenía factura SRI autorizada, se emitirá la Nota de Crédito correspondiente. Esta acción no se puede deshacer.'
              : 'El pedido pasará a estado cancelado y el stock de los productos se repondrá automáticamente en una transacción atómica. Esta acción no se puede deshacer.'
          }
          confirmLabel="Sí, cancelar pedido"
          busy={busy}
          onConfirm={handleConfirmCancel}
          onClose={() => {
            if (!busy) setCancelTarget(null);
          }}
        />
      )}
    </div>
  );
};

export default OrdersPage;
