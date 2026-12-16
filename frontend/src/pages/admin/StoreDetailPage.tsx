import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  CalendarClock,
  Clock,
  FileText,
  Mail,
  MapPin,
  Phone,
  Receipt,
  Store,
  UserRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  adminService,
  type AdminPedido,
  type AdminSuscripcion,
  type AdminTienda,
} from '../../services/admin.service';
import type { EstadoTienda, SolicitudHistoriaProducto } from '../../types';
import { useAdminOutletContext } from './components/context';
import {
  getOrderStatus,
  getPaymentStatus,
  getStoreStatus,
  getStoryStatus,
  getSubscriptionStatus,
  isPendingStory,
} from './components/labels';
import { Avatar, StoryReviewCard } from './components/parts';
import { monthStart, salesByStore } from './components/stats';
import {
  Button,
  Card,
  Chip,
  ConfirmModal,
  EmptyState,
  FeedbackBanner,
  LinkButton,
  LoadingState,
  Pill,
  SectionTitle,
  StatCard,
} from './components/ui';
import {
  avisoCatalogo,
  daysUntil,
  extractErrorMessage,
  money,
  normalizeEstado,
  prettyStamp,
} from './components/utils';

type Tab = 'resumen' | 'historias' | 'pedidos';

export const StoreDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const { refreshPendingCount } = useAdminOutletContext();

  const [tienda, setTienda] = useState<AdminTienda | null>(null);
  const [pedidos, setPedidos] = useState<AdminPedido[]>([]);
  const [historias, setHistorias] = useState<SolicitudHistoriaProducto[]>([]);
  const [suscripciones, setSuscripciones] = useState<AdminSuscripcion[]>([]);
  const [tab, setTab] = useState<Tab>('resumen');
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [suspending, setSuspending] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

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
        const found = tiendasData.find((item) => item.id === id) ?? null;
        setTienda(found);
        setPedidos(pedidosData);
        setHistorias(historiasData);
        setSuscripciones(suscripcionesData);
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudo cargar el detalle de la tienda.'),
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
  }, [id]);

  const storeOrders = useMemo(
    () =>
      tienda
        ? pedidos
            .filter((pedido) => pedido.tiendaId === tienda.id)
            .sort((a, b) => (b.fechaCreacion || '').localeCompare(a.fechaCreacion || ''))
        : [],
    [pedidos, tienda],
  );

  const storeStories = useMemo(
    () =>
      tienda
        ? historias.filter((historia) => historia.vendedorId === tienda.vendedorId)
        : [],
    [historias, tienda],
  );

  const pendingStories = useMemo(
    () => storeStories.filter((story) => isPendingStory(story.estado)).length,
    [storeStories],
  );

  const storeSubscription = useMemo(
    () => (tienda ? suscripciones.find((sub) => sub.tiendaId === tienda.id) : undefined),
    [suscripciones, tienda],
  );

  const monthSummary = useMemo(
    () =>
      tienda
        ? salesByStore(storeOrders, [tienda], monthStart())[0]
        : { tiendaId: '', orders: 0, subtotal: 0, total: 0 },
    [storeOrders, tienda],
  );

  const totalSummary = useMemo(
    () =>
      tienda
        ? salesByStore(storeOrders, [tienda])[0]
        : { tiendaId: '', orders: 0, subtotal: 0, total: 0 },
    [storeOrders, tienda],
  );

  const closeSuspend = () => {
    setSuspending(false);
  };

  const handleUpdateStoreStatus = async (estado: EstadoTienda, motivo?: string) => {
    if (!tienda) return;
    setBusy(true);
    setFeedback(null);
    try {
      const { productosPublicados, ...updated } = await adminService.updateEstadoTienda(
        tienda.id,
        estado,
        motivo,
      );
      setTienda(updated);
      if (estado === 'aprobado') {
        const subsActualizadas = await adminService.getSuscripciones();
        setSuscripciones(subsActualizadas);
      }
      const aviso = avisoCatalogo(productosPublicados, estado === 'aprobado');
      setFeedback({
        type: 'success',
        message:
          estado === 'aprobado'
            ? `Tienda “${tienda.nombreComercial}” aprobada correctamente.${aviso}`
            : `Tienda “${tienda.nombreComercial}” suspendida correctamente.${aviso}`,
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo actualizar el estado de la tienda.'),
      });
    } finally {
      setBusy(false);
      closeSuspend();
    }
  };

  const handleStoryModeration = async (
    story: SolicitudHistoriaProducto,
    estado: 'PUBLICADA' | 'RECHAZADA',
    observaciones?: string,
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await adminService.moderarHistoria(story.id, estado, observaciones);
      setHistorias((prev) => prev.map((item) => (item.id === story.id ? updated : item)));
      setFeedback({
        type: 'success',
        message:
          estado === 'PUBLICADA'
            ? `Historia ${story.codigoHistoria} publicada.`
            : `Historia ${story.codigoHistoria} rechazada.`,
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo moderar la historia.'),
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <LoadingState label="Cargando detalle de la tienda…" />;
  }

  if (!tienda) {
    return (
      <EmptyState
        icon={Store}
        title="No encontramos esta tienda"
        text="Es posible que el identificador no exista o que no tengas permisos para consultarla."
        action={
          <LinkButton to="/admin/stores" variant="primary">
            Volver a tiendas
          </LinkButton>
        }
      />
    );
  }

  const estadoNorm = normalizeEstado(tienda.estado);
  const st = getStoreStatus(tienda.estado);
  const renewDays = storeSubscription ? daysUntil(storeSubscription.fechaFin) : null;
  const responsable = tienda.vendedor
    ? `${tienda.vendedor.nombres} ${tienda.vendedor.apellidos}`.trim()
    : 'Sin responsable asignado';

  const infoRows: { label: string; value: string; icon: LucideIcon; mono?: boolean }[] = [
    { label: 'Responsable', value: responsable, icon: UserRound },
    { label: 'Correo comercial', value: tienda.emailComercial || '—', icon: Mail },
    { label: 'Teléfono', value: tienda.telefono || '—', icon: Phone },
    { label: 'RUC', value: tienda.ruc || '—', icon: FileText, mono: true },
    { label: 'Dirección', value: tienda.direccion || '—', icon: MapPin },
    {
      label: 'Horario de atención',
      value: tienda.horarioAtencion || 'No especificado',
      icon: Clock,
    },
    { label: 'Fecha de registro', value: prettyStamp(tienda.fechaCreacion), icon: CalendarClock },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <Link
        to="/admin/stores"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4A6B4E] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Todas las tiendas
      </Link>

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Avatar name={tienda.nombreComercial} className="h-16 w-16 text-2xl" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-extrabold text-[#2F3A2F] sm:text-2xl">
              {tienda.nombreComercial}
            </h1>
            <p className="text-sm text-[#2F3A2F]/60">
              {responsable} · <span className="font-mono text-xs">{tienda.ruc}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Pill tone={st.tone}>{st.label}</Pill>
              <Pill tone="gray" icon={Store}>
                {tienda.categoriaPrincipal || 'General'}
              </Pill>
              {storeSubscription && (
                <Pill tone={getSubscriptionStatus(storeSubscription.estado).tone} icon={BadgeCheck}>
                  Suscripción {getSubscriptionStatus(storeSubscription.estado).label.toLowerCase()}
                </Pill>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {estadoNorm !== 'aprobado' && (
              <Button disabled={busy} onClick={() => void handleUpdateStoreStatus('aprobado')}>
                {estadoNorm === 'pendiente' ? 'Aprobar tienda' : 'Reactivar tienda'}
              </Button>
            )}
            {estadoNorm !== 'suspendido' && (
              <Button variant="danger" disabled={busy} onClick={() => setSuspending(true)}>
                {estadoNorm === 'pendiente' ? 'Rechazar' : 'Suspender'}
              </Button>
            )}
          </div>
        </div>

        {tienda.descripcion && (
          <p className="mt-4 rounded-2xl bg-[#F7F5EC] p-3.5 text-sm leading-relaxed text-[#2F3A2F]/75">
            {tienda.descripcion}
          </p>
        )}
      </Card>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        <Chip active={tab === 'resumen'} onClick={() => setTab('resumen')}>
          Resumen
        </Chip>
        <Chip active={tab === 'historias'} onClick={() => setTab('historias')} count={pendingStories}>
          Historias
        </Chip>
        <Chip active={tab === 'pedidos'} onClick={() => setTab('pedidos')} count={storeOrders.length}>
          Pedidos
        </Chip>
      </div>

      {tab === 'resumen' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard
              icon={Store}
              label="Ventas del mes"
              value={money(monthSummary.subtotal)}
              hint={`${monthSummary.orders} pedidos (sin IVA)`}
            />
            <StatCard
              icon={Receipt}
              label="Ventas totales"
              value={money(totalSummary.subtotal)}
              hint={`${totalSummary.orders} pedidos activos`}
            />
            <StatCard
              icon={BookOpen}
              label="Historias"
              value={storeStories.length}
              hint={`${pendingStories} en revisión`}
            />
            <StatCard
              icon={BadgeCheck}
              label="Total pedidos"
              value={storeOrders.length}
              hint="Histórico en la plataforma"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-5 sm:p-6 lg:col-span-2">
              <SectionTitle>Datos de la tienda</SectionTitle>
              <dl className="grid gap-x-6 sm:grid-cols-2">
                {infoRows.map(({ label, value, icon: Icon, mono }) => (
                  <div
                    key={label}
                    className="flex items-start gap-3 border-b border-[#2F3A2F]/10 py-3 last:border-0"
                  >
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[#7C9A7F]" />
                    <div className="min-w-0">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">
                        {label}
                      </dt>
                      <dd className={`break-words text-sm text-[#2F3A2F] ${mono ? 'font-mono' : ''}`}>
                        {value}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
            </Card>

            <Card className="h-fit p-5 sm:p-6">
              <SectionTitle>Suscripción vigente</SectionTitle>
              {storeSubscription ? (
                <ul className="space-y-2.5 text-sm text-[#2F3A2F]/75">
                  <li className="flex items-center justify-between gap-2">
                    <span>Estado</span>
                    <Pill tone={getSubscriptionStatus(storeSubscription.estado).tone}>
                      {getSubscriptionStatus(storeSubscription.estado).label}
                    </Pill>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>Plan</span>
                    <b className="truncate text-xs text-[#2F3A2F]">
                      {storeSubscription.plan?.nombre ?? storeSubscription.planId}
                    </b>
                  </li>
                  {storeSubscription.plan && (
                    <>
                      <li className="flex items-center justify-between gap-2">
                        <span>Mensualidad</span>
                        <b className="text-[#2F3A2F]">
                          {money(storeSubscription.plan.precioMensual)} / mes
                        </b>
                      </li>
                      <li className="flex items-center justify-between gap-2">
                        <span>Comisión</span>
                        <b className="text-[#2F3A2F]">
                          {storeSubscription.plan.comisionPorcentaje}% por venta
                        </b>
                      </li>
                    </>
                  )}
                  <li className="flex items-center justify-between gap-2">
                    <span>Inicio</span>
                    <b className="text-[#2F3A2F]">{prettyStamp(storeSubscription.fechaInicio)}</b>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>Vencimiento</span>
                    {renewDays !== null ? (
                      <Pill tone={renewDays < 0 ? 'red' : renewDays <= 7 ? 'amber' : 'green'}>
                        {renewDays < 0
                          ? `Venció hace ${-renewDays} d`
                          : renewDays === 0
                            ? 'Vence hoy'
                            : `en ${renewDays} días`}
                      </Pill>
                    ) : (
                      <b className="text-[#2F3A2F]">{prettyStamp(storeSubscription.fechaFin)}</b>
                    )}
                  </li>
                </ul>
              ) : (
                <p className="rounded-2xl bg-[#F7F5EC] p-4 text-sm text-[#2F3A2F]/60">
                  Esta tienda aún no registra una suscripción activa.
                </p>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === 'historias' && (
        <div className="space-y-3">
          {storeStories.length > 0 ? (
            storeStories.map((story) => {
              if (isPendingStory(story.estado)) {
                return (
                  <StoryReviewCard
                    key={story.id}
                    story={story}
                    storeId={tienda.id}
                    storeName={tienda.nombreComercial}
                    busy={busy}
                    onApprove={(item) => handleStoryModeration(item, 'PUBLICADA')}
                    onReject={(item, obs) => handleStoryModeration(item, 'RECHAZADA', obs)}
                  />
                );
              }
              const storySt = getStoryStatus(story.estado);
              return (
                <Card key={story.id} className="space-y-2 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#2F3A2F]">
                        {story.codigoHistoria} · {story.nombreProducto}
                      </p>
                      <p className="text-xs text-[#2F3A2F]/50">{prettyStamp(story.fechaCreacion)}</p>
                    </div>
                    <Pill tone={storySt.tone}>{storySt.label}</Pill>
                  </div>
                  <p className="rounded-2xl bg-[#F7F5EC] p-3 text-xs italic text-[#2F3A2F]/75">
                    “{story.historiaPropuesta}”
                  </p>
                  {story.observacionesAdmin && (
                    <p className="text-xs text-[#2F3A2F]/65">
                      <b>Observaciones:</b> {story.observacionesAdmin}
                    </p>
                  )}
                </Card>
              );
            })
          ) : (
            <EmptyState
              icon={BookOpen}
              title="Sin historias enviadas"
              text="Esta tienda aún no ha postulado historias narrativas de productos."
            />
          )}
        </div>
      )}

      {tab === 'pedidos' && (
        <div className="space-y-3">
          {storeOrders.length > 0 ? (
            storeOrders.map((order) => {
              const orderSt = getOrderStatus(order.estadoPedido);
              const paySt = getPaymentStatus(order.estadoPago);
              return (
                <Card
                  key={order.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#D9E7D6] text-[#4A6B4E]">
                    <Receipt className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm font-bold text-[#4A6B4E]">
                      #{order.numeroPedido}
                    </p>
                    <p className="text-sm text-[#2F3A2F]/80">
                      {order.nombreCliente} · {prettyStamp(order.fechaCreacion)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={orderSt.tone}>{orderSt.label}</Pill>
                    <Pill tone={paySt.tone}>{paySt.label}</Pill>
                    <span className="ml-1 text-base font-extrabold text-[#2F3A2F]">
                      {money(order.total)}
                    </span>
                  </div>
                </Card>
              );
            })
          ) : (
            <EmptyState
              icon={Receipt}
              title="Sin pedidos registrados"
              text="Cuando los compradores realicen pedidos en esta tienda aparecerán aquí."
            />
          )}
        </div>
      )}

      {suspending && (
        <ConfirmModal
          title={
            estadoNorm === 'pendiente'
              ? `Rechazar a “${tienda.nombreComercial}”`
              : `Suspender “${tienda.nombreComercial}”`
          }
          text="La tienda pasará a estado suspendido y sus productos dejarán de mostrarse en el catálogo hasta que sea reactivada."
          confirmLabel={estadoNorm === 'pendiente' ? 'Sí, rechazar' : 'Sí, suspender'}
          busy={busy}
          reason={{
            placeholder:
              estadoNorm === 'pendiente'
                ? 'Ej: el RUC no coincide con la actividad comercial registrada.'
                : 'Ej: reclamos reiterados por productos en mal estado.',
          }}
          onConfirm={(motivo) => handleUpdateStoreStatus('suspendido', motivo)}
          onClose={closeSuspend}
        />
      )}
    </div>
  );
};

export default StoreDetailPage;
