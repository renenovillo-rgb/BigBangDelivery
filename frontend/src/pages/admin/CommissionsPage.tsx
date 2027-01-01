import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Percent,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Store,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  adminService,
  type AdminLiquidacionComision,
  type AdminResumenComisiones,
} from '../../services/admin.service';
import type { EmisorFacturaCliente, EstadoLiquidacionComision } from '../../types';
import { StoreLink } from './components/parts';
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
  SectionTitle,
  StatCard,
} from './components/ui';
import { extractErrorMessage, inputCls, money, prettyStamp } from './components/utils';

type Filter = 'TODOS' | EstadoLiquidacionComision;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'TODOS', label: 'Todas' },
  { id: 'PENDIENTE', label: 'Pendientes de liquidar' },
  { id: 'LIQUIDADO', label: 'Liquidadas' },
];

const EMPTY_SUMMARY: AdminResumenComisiones = {
  totalBrutoVendido: 0,
  totalComisionesPlataforma: 0,
  totalNetoComercios: 0,
  totalPendienteLiquidar: 0,
  totalLiquidado: 0,
  cantidadLiquidaciones: 0,
  cantidadPendientes: 0,
  cantidadLiquidadas: 0,
};

const EMISOR_META: Record<EmisorFacturaCliente, { short: string; detail: string }> = {
  COMERCIO: {
    short: 'Comercio directo',
    detail:
      'El comercio emite la factura de venta directamente al comprador por el total del pedido; BigBan emite este comprobante interno al comercio únicamente por su comisión de plataforma.',
  },
  PLATAFORMA_TERCEROS: {
    short: 'Plataforma (terceros)',
    detail:
      'Comprobante al comprador emitido por mandato / cuenta de terceros a través de la plataforma comunitaria; BigBan retiene la comisión pactada y transfiere el monto neto al productor.',
  },
};

export const CommissionsPage = () => {
  const [resumen, setResumen] = useState<AdminResumenComisiones>(EMPTY_SUMMARY);
  const [items, setItems] = useState<AdminLiquidacionComision[]>([]);
  const [filter, setFilter] = useState<Filter>('TODOS');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<AdminLiquidacionComision | null>(null);
  const [confirmLiquidate, setConfirmLiquidate] = useState<AdminLiquidacionComision | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

  const loadCommissions = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const data = await adminService.getComisiones();
      setResumen(data.resumen);
      setItems(data.items);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudieron cargar las liquidaciones de comisiones.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    adminService
      .getComisiones()
      .then((data) => {
        if (cancelled) return;
        setResumen(data.resumen);
        setItems(data.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(
              err,
              'No se pudieron cargar las liquidaciones de comisiones.',
            ),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLiquidate = async (target: AdminLiquidacionComision) => {
    setBusyId(target.id);
    setFeedback(null);
    try {
      await adminService.liquidarComision(target.id);
      const refreshed = await adminService.getComisiones();
      setResumen(refreshed.resumen);
      setItems(refreshed.items);
      if (previewItem?.id === target.id) {
        const updatedPreview = refreshed.items.find((x) => x.id === target.id) ?? null;
        setPreviewItem(updatedPreview);
      }
      setConfirmLiquidate(null);
      setFeedback({
        type: 'success',
        message: `Factura ${target.numeroFacturaPlataforma} marcada como liquidada y registrada en auditoría.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo liquidar la comisión.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [emittingSriId, setEmittingSriId] = useState<string | null>(null);
  const [downloadingRideId, setDownloadingRideId] = useState<string | null>(null);

  const handleDownloadPdf = async (target: AdminLiquidacionComision) => {
    setDownloadingId(target.id);
    setFeedback(null);
    try {
      await adminService.descargarPdfComision(target.id, target.numeroFacturaPlataforma);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo descargar el PDF de la comisión.'),
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleEmitSri = async (target: AdminLiquidacionComision) => {
  setEmittingSriId(target.id);
  setFeedback(null);
  try {
    const resp = await adminService.emitirSriComision(target.id);
    const refreshed = await adminService.getComisiones();
    setResumen(refreshed.resumen);
    setItems(refreshed.items);
    if (previewItem?.id === target.id) {
      const updatedPreview = refreshed.items.find((x) => x.id === target.id) ?? null;
      setPreviewItem(updatedPreview);
    }
    setFeedback({
      type: 'success',
      message: resp?.mensaje || `Factura SRI emitida para ${target.numeroFacturaPlataforma}.`,
    });
  } catch (err) {
    setFeedback({
      type: 'error',
      message: extractErrorMessage(err, 'No se pudo emitir la factura de comisión al SRI.'),
    });
  } finally {
    setEmittingSriId(null);
  }
};

const handleDownloadRide = async (target: AdminLiquidacionComision) => {
  setDownloadingRideId(target.id);
  setFeedback(null);
  try {
    await adminService.descargarRideComision(
      target.id,
      target.sriNumeroFactura ?? target.numeroFacturaPlataforma,
    );
  } catch (err) {
    setFeedback({
      type: 'error',
      message: extractErrorMessage(err, 'No se pudo descargar el RIDE (SRI).'),
    });
  } finally {
    setDownloadingRideId(null);
  }
  };

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      items
        .filter((item) => filter === 'TODOS' || item.estadoLiquidacion === filter)
        .filter((item) => {
          if (!q) return true;
          const haystack = [
            item.numeroFacturaPlataforma,
            item.pedido?.numeroPedido ?? '',
            item.tienda?.nombreComercial ?? '',
            item.tienda?.ruc ?? '',
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        }),
    [items, filter, q],
  );

  if (loading) {
    return <LoadingState label="Cargando comisiones y facturas de plataforma…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Comisiones y Facturas"
        subtitle="Facturación automática de comisiones de BigBan sobre pedidos entregados y conciliación de pagos a comercios."
        action={
          <Button variant="secondary" size="sm" onClick={() => void loadCommissions()}>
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

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          icon={TrendingUp}
          label="Total bruto vendido"
          value={money(resumen.totalBrutoVendido)}
          hint={`${resumen.cantidadLiquidaciones} pedido${resumen.cantidadLiquidaciones === 1 ? '' : 's'} entregado${resumen.cantidadLiquidaciones === 1 ? '' : 's'}`}
        />
        <StatCard
          icon={Percent}
          label="Comisiones BigBan"
          value={money(resumen.totalComisionesPlataforma)}
          hint="Facturadas por la plataforma"
          accent
        />
        <StatCard
          icon={Wallet}
          label="Neto a comercios"
          value={money(resumen.totalNetoComercios)}
          hint={`Liquidado: ${money(resumen.totalLiquidado)}`}
        />
        <StatCard
          icon={Clock}
          label="Pendiente de liquidar"
          value={money(resumen.totalPendienteLiquidar)}
          hint={`${resumen.cantidadPendientes} factura${resumen.cantidadPendientes === 1 ? '' : 's'} abierta${resumen.cantidadPendientes === 1 ? '' : 's'}`}
        />
      </div>

      {/* Filtros y buscador */}
      <div className="space-y-4">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
          {FILTERS.map((f) => (
            <Chip
              key={f.id}
              active={filter === f.id}
              onClick={() => setFilter(f.id)}
              count={
                f.id === 'TODOS'
                  ? items.length
                  : items.filter((i) => i.estadoLiquidacion === f.id).length
              }
            >
              {f.label}
            </Chip>
          ))}
        </div>

        <div className="flex items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4A6B4E] sm:max-w-md">
          <Search className="h-5 w-5 shrink-0 text-[#7C9A7F]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca por COM-000001, pedido, tienda o RUC…"
            aria-label="Buscar liquidaciones de comisión"
            className={inputCls}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
              <X className="h-4 w-4 text-[#2F3A2F]/50" />
            </button>
          )}
        </div>
      </div>

      {/* Tabla de liquidaciones */}
      {filtered.length > 0 ? (
        <Card className="p-5 sm:p-6">
          <SectionTitle>Facturas de comisión emitidas al comercio</SectionTitle>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-[#6B7A6B]">
                <tr>
                  <th className="pb-3 pr-3">Factura BigBan</th>
                  <th className="pb-3 pr-3">Pedido</th>
                  <th className="pb-3 pr-3">Comercio</th>
                  <th className="pb-3 pr-3">Factura cliente</th>
                  <th className="pb-3 pr-3 text-right">Venta bruta</th>
                  <th className="pb-3 pr-3 text-right">Comisión</th>
                  <th className="pb-3 pr-3 text-right">Neto comercio</th>
                  <th className="pb-3 pr-3">Estado</th>
                  <th className="pb-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2F3A2F]/10">
                {filtered.map((item) => {
                  const isLiquidado = item.estadoLiquidacion === 'LIQUIDADO';
                  return (
                    <tr key={item.id}>
                      <td className="py-3.5 pr-3">
                        <span className="block font-mono text-xs font-bold text-[#4A6B4E]">
                          {item.numeroFacturaPlataforma}
                        </span>
                        <span className="text-[11px] text-[#2F3A2F]/50">
                          {prettyStamp(item.fechaEmision)}
                        </span>
                      </td>
                      <td className="py-3.5 pr-3 font-mono text-xs font-semibold text-[#2F3A2F]">
                        #{item.pedido?.numeroPedido ?? item.pedidoId.slice(0, 8)}
                      </td>
                      <td className="py-3.5 pr-3">
                        {item.tienda ? (
                          <div>
                            <StoreLink id={item.tienda.id} name={item.tienda.nombreComercial} />
                            <span className="block font-mono text-[11px] text-[#6B7A6B]">
                              RUC: {item.tienda.ruc}
                            </span>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-[#6B7A6B]">{item.tiendaId}</span>
                        )}
                      </td>
                      <td className="py-3.5 pr-3">
                        <Pill
                          tone={item.emisorFacturaCliente === 'COMERCIO' ? 'blue' : 'teal'}
                          icon={Building2}
                        >
                          {EMISOR_META[item.emisorFacturaCliente].short}
                        </Pill>
                      </td>
                      <td className="py-3.5 pr-3 text-right font-semibold text-[#2F3A2F]">
                        {money(item.montoBrutoPedido)}
                      </td>
                      <td className="py-3.5 pr-3 text-right">
                        <span className="font-bold text-[#4A6B4E]">
                          {money(item.montoComision)}
                        </span>
                        <span className="block text-[11px] text-[#6B7A6B]">
                          ({item.porcentajeComision}%)
                        </span>
                      </td>
                      <td className="py-3.5 pr-3 text-right">
                        <span className="font-extrabold text-[#2F3A2F]">
                          {money(item.montoNetoComercio)}
                        </span>
                        {Number(item.montoPenalizaciones ?? 0) > 0 && (
                          <span className="block text-[11px] font-semibold text-[#991B1B]">
                            Multa: -{money(item.montoPenalizaciones ?? 0)}
                          </span>
                        )}
                        {!isLiquidado && Number(item.penalizacionesPendientesTienda ?? 0) > 0 && (
                          <span className="block text-[11px] font-semibold text-[#92400E]">
                            Por descontar: {money(item.penalizacionesPendientesTienda ?? 0)}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pr-3">
                        <Pill
                          tone={isLiquidado ? 'green' : 'amber'}
                          icon={isLiquidado ? BadgeCheck : Clock}
                        >
                          {isLiquidado ? 'Liquidado' : 'Pendiente'}
                        </Pill>
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setPreviewItem(item)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Ver factura
                          </Button>
                          {!isLiquidado && (
                            <Button
                              size="sm"
                              disabled={busyId === item.id}
                              onClick={() => setConfirmLiquidate(item)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Liquidar
                            </Button>
                          )}
                        </div>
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
          icon={Receipt}
          title={q ? 'No encontramos liquidaciones' : 'Aún no hay comisiones generadas'}
          text={
            q
              ? `Ninguna factura coincide con “${query}”.`
              : 'Cada vez que un vendedor confirme la entrega de un pedido con evidencia fotográfica, se emitirá aquí automáticamente su factura de comisión.'
          }
        />
      )}

      {/* Modal de Vista previa de Factura de Comisión */}
      {previewItem && (
        <Modal
          wide
          onClose={() => setPreviewItem(null)}
          title={`Factura de Comisión · ${previewItem.numeroFacturaPlataforma}`}
          subtitle={`Emitida el ${prettyStamp(previewItem.fechaEmision)} · Pedido origen #${previewItem.pedido?.numeroPedido ?? previewItem.pedidoId}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPreviewItem(null)}>
                Cerrar
              </Button>

              <Button
                variant="secondary"
                disabled={downloadingId === previewItem.id}
                onClick={() => void handleDownloadPdf(previewItem)}
              >
                <Download className="h-4 w-4" />
                {downloadingId === previewItem.id ? 'Descargando…' : 'PDF Interno'}
              </Button>

              {previewItem.sriEstado === 'AUTORIZADA' && previewItem.facturaSriId ? (
                <Button
                  variant="secondary"
                  disabled={downloadingRideId === previewItem.id}
                  onClick={() => void handleDownloadRide(previewItem)}
                >
                  <FileCheck2 className="h-4 w-4" />
                  {downloadingRideId === previewItem.id ? 'Descargando…' : 'Descargar RIDE (SRI)'}
                </Button>
              ) : (
                <Button
                  disabled={emittingSriId === previewItem.id}
                  onClick={() => void handleEmitSri(previewItem)}
                >
                  <Send className="h-4 w-4" />
                  {emittingSriId === previewItem.id ? 'Emitiendo al SRI…' : 'Emitir al SRI'}
                </Button>
              )}

              {previewItem.estadoLiquidacion === 'PENDIENTE' && (
                <Button
                  disabled={busyId === previewItem.id}
                  onClick={() => setConfirmLiquidate(previewItem)}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Marcar como liquidado
                </Button>
              )}
            </>
          }
        >
          <div className="space-y-4 pb-2">
            {/* Cabecera Emisor / Receptor */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-[#FFFFFF] p-4 text-xs ring-1 ring-black/5">
                <p className="font-bold uppercase tracking-wider text-[#4A6B4E]">
                  Emisor (Plataforma)
                </p>
                <p className="mt-1 text-sm font-extrabold text-[#2F3A2F]">
                  BigBan · Fundación Horizonte Sostenible
                </p>
                <p className="mt-0.5 text-[#2F3A2F]/65">
                  Comprobante interno de comisión tecnológica y gestión comunitaria
                </p>
                <p className="mt-1 font-mono text-[#2F3A2F]/80">
                  N° {previewItem.numeroFacturaPlataforma}
                </p>
              </div>

              <div className="rounded-2xl bg-[#FFFFFF] p-4 text-xs ring-1 ring-black/5">
                <p className="font-bold uppercase tracking-wider text-[#6B7A6B]">
                  Comercio facturado
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-[#2F3A2F]">
                  <Store className="h-4 w-4 text-[#4A6B4E]" />
                  {previewItem.tienda?.nombreComercial ?? 'Comercio afiliado'}
                </p>
                <p className="mt-0.5 font-mono text-[#2F3A2F]/75">
                  RUC / ID: {previewItem.tienda?.ruc ?? '—'}
                </p>
                <p className="mt-0.5 truncate text-[#2F3A2F]/65">
                  {previewItem.tienda?.emailComercial ?? '—'} ·{' '}
                  {previewItem.tienda?.direccion ?? ''}
                </p>
              </div>
            </div>

            {/* Desglose financiero exacto */}
            <div className="overflow-hidden rounded-2xl bg-[#FFFFFF] ring-1 ring-black/5">
  <div className="border-b border-[#2F3A2F]/10 bg-[#D9E7D6]/50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-[#355238]">
    Conciliación financiera del pedido #{previewItem.pedido?.numeroPedido ?? ''}
  </div>

  <div className="divide-y divide-[#2F3A2F]/10 px-4 text-sm">
    {/* Fila: Venta bruta */}
    <div className="flex items-center justify-between py-3">
      <div>
        <p className="font-semibold text-[#2F3A2F]">Monto bruto vendido del pedido</p>
        <p className="text-xs text-[#2F3A2F]/55">
          Total cobrado al comprador (subtotal + IVA + envío - descuentos)
        </p>
      </div>
      <span className="font-bold text-[#2F3A2F]">
        {money(previewItem.montoBrutoPedido)}
      </span>
    </div>

    {/* Fila: Comisión */}
    <div className="flex items-center justify-between py-3">
      <div>
        <p className="font-semibold text-[#4A6B4E]">
          Comisión plataforma BigBan ({previewItem.porcentajeComision}%)
        </p>
        <p className="text-xs text-[#2F3A2F]/55">
          Valor facturado por BigBan al comercio según su plan de suscripción vigente
        </p>
      </div>
      <span className="font-bold text-[#4A6B4E]">
        -{money(previewItem.montoComision)}
      </span>
    </div>

    {/* Fila independiente: Penalizaciones aplicadas */}
    {Number(previewItem.montoPenalizaciones ?? 0) > 0 && (
      <div className="flex items-center justify-between py-3">
        <div>
          <p className="font-semibold text-[#991B1B]">
            Descuento por penalizaciones
          </p>
          <p className="text-xs text-[#2F3A2F]/55">
            Multas pendientes aplicadas en esta liquidación
          </p>
        </div>
        <span className="font-bold text-[#991B1B]">
          -{money(previewItem.montoPenalizaciones ?? 0)}
        </span>
      </div>
    )}

    {/* Fila independiente: Aviso de multas pendientes */}
    {previewItem.estadoLiquidacion === 'PENDIENTE' &&
      Number(previewItem.penalizacionesPendientesTienda ?? 0) > 0 && (
        <div className="-mx-4 flex items-center justify-between bg-[#FEF3C7]/40 px-4 py-3">
          <div>
            <p className="font-semibold text-[#92400E]">
              Aviso: multas pendientes de la tienda
            </p>
            <p className="text-xs text-[#92400E]/80">
              Al marcar como liquidado se intentarán descontar automáticamente de este pago.
            </p>
          </div>
          <span className="font-bold text-[#92400E]">
            -{money(previewItem.penalizacionesPendientesTienda ?? 0)}
          </span>
        </div>
      )}

    {/* Fila: Neto al comercio */}
    <div className="-mx-4 flex items-center justify-between bg-[#F7F5EC]/60 px-4 py-3.5">
      <div>
        <p className="text-base font-extrabold text-[#2F3A2F]">
          Neto correspondiente al comercio
        </p>
        <p className="text-xs text-[#2F3A2F]/60">
          Venta bruta ({money(previewItem.montoBrutoPedido)}) − Comisión BigBan (
          {money(previewItem.montoComision)})
          {Number(previewItem.montoPenalizaciones ?? 0) > 0
            ? ` − Penalizaciones (${money(previewItem.montoPenalizaciones ?? 0)})`
            : ''}
        </p>
      </div>
      <span className="text-lg font-extrabold text-[#2F3A2F]">
        {money(previewItem.montoNetoComercio)}
      </span>
    </div>
  </div>
</div>

            {/* Esquema de facturación al comprador */}
            <div className="rounded-2xl bg-[#FFFFFF] p-4 text-xs leading-relaxed text-[#2F3A2F]/80 ring-1 ring-black/5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wide text-[#6B7A6B]">
                  Responsable de facturación al cliente final
                </span>
                <Pill
                  tone={previewItem.emisorFacturaCliente === 'COMERCIO' ? 'blue' : 'teal'}
                  icon={Building2}
                >
                  {EMISOR_META[previewItem.emisorFacturaCliente].short}
                </Pill>
              </div>
              <p className="mt-2">{EMISOR_META[previewItem.emisorFacturaCliente].detail}</p>
            </div>

            {/* Estado de liquidación */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#D9E7D6]/50 px-4 py-3 text-xs">
              <span className="font-semibold text-[#2F3A2F]">Estado de conciliación:</span>
              <div className="flex items-center gap-2">
                <Pill
                  tone={previewItem.estadoLiquidacion === 'LIQUIDADO' ? 'green' : 'amber'}
                  icon={previewItem.estadoLiquidacion === 'LIQUIDADO' ? BadgeCheck : Clock}
                >
                  {previewItem.estadoLiquidacion === 'LIQUIDADO'
                    ? 'Liquidado'
                    : 'Pendiente de liquidar'}
                </Pill>
                {previewItem.fechaLiquidacion && (
                  <span className="text-[#2F3A2F]/65">
                    ({prettyStamp(previewItem.fechaLiquidacion)})
                  </span>
                )}
              </div>
            </div>

            {/* Datos de facturación SRI (fuera de la barra verde) */}
            {previewItem.sriEstado && (
              <div className="rounded-2xl bg-[#FFFFFF] p-4 text-xs leading-relaxed text-[#2F3A2F]/80 ring-1 ring-black/5">
                <p className="font-bold uppercase tracking-wide text-[#4A6B4E]">
                  Comprobante electrónico SRI
                </p>
                <p className="mt-1">
                  <strong>Estado SRI:</strong> {previewItem.sriEstado}
                </p>
                {previewItem.sriNumeroFactura && (
                  <p>
                    <strong>Factura SRI:</strong> {previewItem.sriNumeroFactura}
                  </p>
                )}
                {previewItem.sriClaveAcceso && (
                  <p className="mt-1 break-all font-mono text-[11px] opacity-75">
                    <strong>Clave de acceso:</strong> {previewItem.sriClaveAcceso}
                  </p>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Confirmación para marcar como liquidado */}
      {confirmLiquidate && (
        <ConfirmModal
          title={`Liquidar ${confirmLiquidate.numeroFacturaPlataforma}`}
          text={
              Number(confirmLiquidate.penalizacionesPendientesTienda ?? 0) > 0
                ? `Se marcará como liquidada la comisión de ${money(confirmLiquidate.montoComision)} para “${confirmLiquidate.tienda?.nombreComercial ?? 'la tienda'}”. Atención: esta tienda tiene ${money(confirmLiquidate.penalizacionesPendientesTienda ?? 0)} en multas pendientes que se descontarán automáticamente del neto (${money(confirmLiquidate.montoNetoComercio)}) según saldo disponible.`
                : `Se marcará como liquidada la comisión de ${money(confirmLiquidate.montoComision)} (neto comercio: ${money(confirmLiquidate.montoNetoComercio)}) para “${confirmLiquidate.tienda?.nombreComercial ?? 'la tienda'}” y quedará registrado en la bitácora administrativa.`
            }
          confirmLabel={
            busyId === confirmLiquidate.id ? 'Liquidando…' : 'Sí, marcar como liquidado'
          }
          busy={busyId === confirmLiquidate.id}
          onConfirm={() => handleLiquidate(confirmLiquidate)}
          onClose={() => {
            if (!busyId) setConfirmLiquidate(null);
          }}
        />
      )}
    </div>
  );
};

export default CommissionsPage;
