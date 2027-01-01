import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Camera,
  Check,
  Clock,
  FileText,
  Loader2,
  MapPin,
  Phone,
  Receipt,
  Search,
  Truck,
  Upload,
  X,
  AlertOctagon,
  RotateCcw,
} from 'lucide-react';
import type { EstadoPedido, Pedido } from '../../types';
import { useSeller } from './sellerContext';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Modal,
  PageHeading,
  Pill,
} from '../../components/ui';
import {
  NEXT_ORDER_STEP,
  ORDER_STATUS,
  ORDER_STEPS,
  PAYMENT_LABEL,
  inputCls,
  money,
  prettyStamp,
} from '../../components/utils';
import { sellerApi, type PenalizacionVendedor } from './services/sellerApi';
import { PAGO_ESTADO } from '../../components/pagos';

/** Efectivo y transferencia se cobran al entregar: el vendedor registra el monto (diagrama 3.2). */
const esContraEntrega = (o: Pedido) => o.pago?.metodo === 'efectivo' || o.pago?.metodo === 'transferencia';

type Filter = 'TODOS' | 'NUEVOS' | 'EN_CURSO' | 'LISTOS' | 'ENTREGADOS' | 'CANCELADOS';

const FILTERS: { id: Filter; label: string; match: EstadoPedido[] }[] = [
  { id: 'TODOS', label: 'Todos', match: [] },
  { id: 'NUEVOS', label: 'Nuevos', match: ['PENDIENTE'] },
  { id: 'EN_CURSO', label: 'En curso', match: ['CONFIRMADO', 'EN_PREPARACION'] },
  { id: 'LISTOS', label: 'Listos para entrega', match: ['LISTO'] },
  { id: 'ENTREGADOS', label: 'Entregados', match: ['COMPLETADO'] },
  { id: 'CANCELADOS', label: 'Cancelados', match: ['CANCELADO'] },
];



const CANCEL_REASONS = [
  'Sin stock suficiente',
  'Fuera de horario de atención',
  'Dirección fuera de la zona de entrega',
  'No pude contactar al cliente',
];

const MAX_EVIDENCE_DIMENSION = 800;
const JPEG_QUALITY_PRIMARY = 0.7;
const JPEG_QUALITY_FALLBACK = 0.5;
const MAX_EVIDENCE_BYTES = 390 * 1024; // Margen seguro bajo 400 KB

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((b64.length * 3) / 4);
}

/** Redimensiona y comprime una imagen en <canvas> a máx. 800px / JPEG calidad 0.7 (< 400 KB). */
async function compressEvidenceImage(file: File): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      element.src = objectUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > MAX_EVIDENCE_DIMENSION || height > MAX_EVIDENCE_DIMENSION) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * MAX_EVIDENCE_DIMENSION) / width));
        width = MAX_EVIDENCE_DIMENSION;
      } else {
        width = Math.max(1, Math.round((width * MAX_EVIDENCE_DIMENSION) / height));
        height = MAX_EVIDENCE_DIMENSION;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo preparar el lienzo para comprimir la foto.');
    }

    // Fondo blanco para imágenes PNG con transparencia al convertir a JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY_PRIMARY);
    let bytes = estimateBase64Bytes(dataUrl);
    if (bytes > MAX_EVIDENCE_BYTES) {
      dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY_FALLBACK);
      bytes = estimateBase64Bytes(dataUrl);
    }
    if (bytes > 400 * 1024) {
      throw new Error('La imagen sigue superando 400 KB tras comprimir. Prueba con otra foto.');
    }

    return { dataUrl, sizeKb: Math.max(1, Math.round(bytes / 1024)) };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const formatIsoDateTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-EC', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

const summary = (o: Pedido) => o.items.map((i) => `${i.cantidad}× ${i.nombreProducto}`).join(', ');

/* Barra de progreso del pedido: Recibido → Confirmado → Preparación → Listo → Entregado */
const OrderProgress = ({ status }: { status: EstadoPedido }) => {
  if (status === 'CANCELADO') return null;
  const current = ORDER_STEPS.findIndex((s) => s.id === status);
  return (
    <ol className="flex items-center" aria-label="Progreso del pedido">
      {ORDER_STEPS.map((s, i) => (
        <li key={s.id} className="flex flex-1 items-center last:flex-none">
          <div className="flex flex-col items-center gap-1">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                i <= current
                  ? 'bg-[#4F6F52] text-[#F7F3E8]'
                  : 'bg-white text-[#2F3A2F]/40 ring-1 ring-black/10'
              }`}
            >
              {i < current ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span
              className={`text-[10px] font-semibold ${
                i <= current ? 'text-[#4F6F52]' : 'text-[#2F3A2F]/40'
              }`}
            >
              {s.label}
            </span>
          </div>
          {i < ORDER_STEPS.length - 1 && (
            <div
              className={`mx-1 mb-4 h-1 flex-1 rounded-full ${
                i < current ? 'bg-[#4F6F52]' : 'bg-[#2F3A2F]/10'
              }`}
            />
          )}
        </li>
      ))}
    </ol>
  );
};

const TotalsBox = ({ order }: { order: Pedido }) => (
  <div className="space-y-1.5 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
    <div className="flex justify-between text-[#2F3A2F]/70">
      <span>Subtotal</span>
      <span>{money(order.subtotal)}</span>
    </div>
    <div className="flex justify-between text-[#2F3A2F]/70">
      <span>IVA</span>
      <span>{money(order.montoIva)}</span>
    </div>
    {order.costoEnvio > 0 && (
      <div className="flex justify-between text-[#2F3A2F]/70">
        <span>Envío</span>
        <span>{money(order.costoEnvio)}</span>
      </div>
    )}
    {order.descuento > 0 && (
      <div className="flex justify-between text-[#4F6F52]">
        <span>Descuento</span>
        <span>-{money(order.descuento)}</span>
      </div>
    )}
    <div className="flex justify-between border-t border-[#2F3A2F]/10 pt-2 text-base font-extrabold text-[#2F3A2F]">
      <span>Total</span>
      <span>{money(order.total)}</span>
    </div>
  </div>
);

const ACCEPT_WINDOW_MS = 30 * 60 * 1000;

function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return '00:00';
  const totalSec = Math.floor(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getOrderRemainingMs(o: Pedido, nowMs: number): number | null {
  if (o.estadoPedido !== 'PENDIENTE') return null;
  const raw = o.fechaCreacion.replace(' ', 'T');
  const hasTz = /[zZ]$|[+-]\d{2}:\d{2}$/.test(raw);
  const createdMs = new Date(hasTz ? raw : `${raw}Z`).getTime();
  if (Number.isNaN(createdMs)) return null;
  return createdMs + ACCEPT_WINDOW_MS - nowMs;
}

  const PENALIZACION_MOTIVO_LABEL: Record<PenalizacionVendedor['motivo'], string> = {
    CANCELACION_VENDEDOR: 'Cancelación por vendedor',
    SIN_RESPUESTA: 'Sin respuesta (30 min)',
  };

  const PENALIZACION_ESTADO_LABEL: Record<
    PenalizacionVendedor['estado'],
    { label: string; tone: 'amber' | 'gray' | 'green' }
  > = {
    PENDIENTE_DESCUENTO: { label: 'Pendiente de descuento', tone: 'amber' },
    APLICADA: { label: 'Aplicada', tone: 'gray' },
    CONDONADA: { label: 'Condonada', tone: 'green' },
  };

export const SellerOrdersPage = () => {
  const {
    orders,
    products,
    confirmOrder,
    advanceOrder,
    cancelOrder,
    cuenta,
    notify,
    refrescarFacturas,
    refrescarPedidos,
  } = useSeller();

  const real = cuenta === 'lista';
  const acceptLabel = real ? 'Aceptar pedido' : 'Aceptar y facturar';

  // --- 1. Estados de filtros y modales ---
  const [filter, setFilter] = useState<Filter>('TODOS');
  const [query, setQuery] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [invoiceNote, setInvoiceNote] = useState('');

  // Modal de avance de estado con nota operativa y foto de evidencia al entregar
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const [advanceNote, setAdvanceNote] = useState('');
  const [evidenceDataUrl, setEvidenceDataUrl] = useState<string>('');
  const [evidenceSizeKb, setEvidenceSizeKb] = useState<number | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  const [submittingAdvance, setSubmittingAdvance] = useState(false);
  const [montoCobrado, setMontoCobrado] = useState('');

  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Reloj en vivo para la cuenta regresiva de 30 min en pedidos PENDIENTE
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  // Penalizaciones / multas del vendedor
  const [penalizaciones, setPenalizaciones] = useState<PenalizacionVendedor[]>([]);
  const [totalPendienteMultas, setTotalPendienteMultas] = useState(0);
  const [penalizacionesOpen, setPenalizacionesOpen] = useState(false);

  useEffect(() => {
    if (!real) return;

    const cargarPenalizaciones = () => {
      sellerApi
        .getPenalizaciones()
        .then((res) => {
          setPenalizaciones(Array.isArray(res?.penalizaciones) ? res.penalizaciones : []);
          setTotalPendienteMultas(Number(res?.totalPendiente) || 0);
        })
        .catch(() => {
          setPenalizaciones([]);
          setTotalPendienteMultas(0);
        });
    };

    cargarPenalizaciones();

    const intervalId = setInterval(() => {
      void refrescarPedidos();
      cargarPenalizaciones();
    }, 20_000);

    return () => clearInterval(intervalId);
  }, [real, orders.length, refrescarPedidos]);

  // Modal de Nota de Crédito SRI (pedidos COMPLETADO con factura)
  const [creditNoteId, setCreditNoteId] = useState<string | null>(null);
  const [creditMotivo, setCreditMotivo] = useState('');
  const [creditError, setCreditError] = useState<string | null>(null);
  const [submittingCredit, setSubmittingCredit] = useState(false);

  // --- 2. Variables derivadas (siempre después de los useState) ---
  const byId = (id: string | null) => orders.find((o) => o.id === id);
  const detail = byId(detailId);
  const invoice = byId(invoiceId);
  const advancing = byId(advancingId);
  const cancelling = byId(cancelId);
  const creditOrder = byId(creditNoteId);

  // --- 3. Funciones de Nota de Crédito ---
  const openCreditNote = (id: string) => {
    setDetailId(null);
    setCreditNoteId(id);
    setCreditMotivo('');
    setCreditError(null);
  };

  const submitCreditNote = async () => {
    if (!creditOrder) return;
    if (!creditMotivo.trim()) {
      setCreditError('Indica el motivo de la devolución o nota de crédito.');
      return;
    }
    setCreditError(null);
    setSubmittingCredit(true);
    try {
      await sellerApi.emitirNotaCredito(creditOrder.id, { motivo: creditMotivo.trim() });
      notify(`Nota de crédito emitida para el pedido #${creditOrder.numeroPedido}.`, 'ok');
      await refrescarFacturas();
      await refrescarPedidos(); // ← agrega esto
      setCreditNoteId(null);
    } catch (err) {
      setCreditError(
        err instanceof Error ? err.message : 'No se pudo emitir la nota de crédito.',
      );
    } finally {
      setSubmittingCredit(false);
    }
  };

  const countFor = (f: (typeof FILTERS)[number]) =>
    f.id === 'TODOS' ? orders.length : orders.filter((o) => f.match.includes(o.estadoPedido)).length;
  const active = FILTERS.find((f) => f.id === filter)!;
  const q = query.trim().toLowerCase();
  const list = orders
    .filter((o) => active.id === 'TODOS' || active.match.includes(o.estadoPedido))
    .filter((o) => !q || `${o.numeroPedido} ${o.nombreCliente}`.toLowerCase().includes(q))
    .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion));

  const shortages = (o: Pedido) =>
    real
      ? []
      : o.items.filter((i) => {
          const p = products.find((x) => x.id === i.productoId);
          return p?.stock !== undefined && p.stock < i.cantidad;
        });

  const openCancel = (id: string) => {
    setDetailId(null);
    setCancelId(id);
    setReason('');
    setReasonError(false);
  };

  const openInvoice = (id: string) => {
    setDetailId(null);
    setInvoiceNote('');
    setInvoiceId(id);
  };

  const openAdvance = (id: string) => {
    setDetailId(null);
    setAdvancingId(id);
    setAdvanceNote('');
    setMontoCobrado(String(orders.find((o) => o.id === id)?.total ?? ''));
    setEvidenceDataUrl('');
    setEvidenceSizeKb(null);
    setAdvanceError(null);
  };

  const closeAdvance = () => {
    if (submittingAdvance) return;
    setAdvancingId(null);
    setAdvanceError(null);
  };

  const closeCancel = () => {
    if (submittingCancel) return;
    setCancelId(null);
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAdvanceError(null);
    setCompressingPhoto(true);
    try {
      const { dataUrl, sizeKb } = await compressEvidenceImage(file);
      setEvidenceDataUrl(dataUrl);
      setEvidenceSizeKb(sizeKb);
    } catch (err) {
      setEvidenceDataUrl('');
      setEvidenceSizeKb(null);
      setAdvanceError(
        err instanceof Error ? err.message : 'No se pudo procesar la fotografía de entrega.',
      );
    } finally {
      setCompressingPhoto(false);
      e.target.value = '';
    }
  };

  const submitCancel = async () => {
    if (!reason.trim()) {
      setReasonError(true);
      return;
    }
    if (!cancelling) return;

    setSubmittingCancel(true);
    try {
      await cancelOrder(cancelling.id, reason.trim());
      setCancelId(null);
    } finally {
      setSubmittingCancel(false);
    }
  };

  const submitInvoice = async () => {
    if (!invoice) return;
    setSubmittingAdvance(true);
    try {
      await confirmOrder(invoice.id, {
        ...(invoiceNote.trim() ? { nota: invoiceNote.trim() } : {}),
      });
      setInvoiceId(null);
    } finally {
      setSubmittingAdvance(false);
    }
  };

  const submitAdvance = async () => {
    if (!advancing) return;
    const nextStep = NEXT_ORDER_STEP[advancing.estadoPedido];
    if (!nextStep) return;

    const requiresEvidence = nextStep.next === 'COMPLETADO';
    if (requiresEvidence && !evidenceDataUrl) {
      setAdvanceError(
        'Debes adjuntar una foto de evidencia de entrega antes de marcar el pedido como entregado.',
      );
      return;
    }

    const registraCobro = requiresEvidence && esContraEntrega(advancing);
    const cobrado = Number(montoCobrado.replace(',', '.'));
    if (registraCobro && (!montoCobrado.trim() || !Number.isFinite(cobrado) || cobrado < 0)) {
      setAdvanceError('Indica el monto que cobraste al entregar.');
      return;
    }

    setAdvanceError(null);
    setSubmittingAdvance(true);
    try {
      const ok = await advanceOrder(advancing.id, {
        ...(advanceNote.trim() ? { nota: advanceNote.trim() } : {}),
        ...(requiresEvidence ? { evidenciaUrl: evidenceDataUrl } : {}),
        ...(registraCobro ? { montoCobrado: Math.round(cobrado * 100) / 100 } : {}),
      });
      if (ok !== false) {
        setAdvancingId(null);
      }
    } finally {
      setSubmittingAdvance(false);
    }
  };

  const canCancel = (o: Pedido) =>
    ['CONFIRMADO', 'EN_PREPARACION', 'LISTO'].includes(o.estadoPedido);

  const advancingStep = advancing ? NEXT_ORDER_STEP[advancing.estadoPedido] : undefined;
  const requiresPhoto = advancingStep?.next === 'COMPLETADO';

  return (
    <div className="space-y-5">
      <PageHeading
        title="Pedidos"
        subtitle="Acepta las solicitudes, registra notas operativas y adjunta evidencia fotográfica al entregar."
        action={
          real && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPenalizacionesOpen(true)}
            >
              <AlertOctagon className="h-4 w-4 text-[#B4533C]" />
              Multas{penalizaciones.length > 0 ? ` (${penalizaciones.length})` : ''}
            </Button>
          )
        }
      />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        {FILTERS.map((f) => (
          <Chip
            key={f.id}
            active={filter === f.id}
            onClick={() => setFilter(f.id)}
            count={countFor(f)}
          >
            {f.label}
          </Chip>
        ))}
      </div>

      <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4F6F52] sm:max-w-md">
        <Search className="h-5 w-5 shrink-0 text-[#86A789]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Busca por N° de pedido o cliente…"
          aria-label="Buscar pedidos"
          className={inputCls}
        />
        {query && (
          <button onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
            <X className="h-4 w-4 text-[#2F3A2F]/50" />
          </button>
        )}
      </div>

      {list.length ? (
        <div className="space-y-3">
          {list.map((o) => {
            const st = ORDER_STATUS[o.estadoPedido];
            const step = NEXT_ORDER_STEP[o.estadoPedido];
            const remainingMs = getOrderRemainingMs(o, nowMs);
            return (
              <Card key={o.id} className="p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#DCE8D2] text-[#4F6F52]">
                    <Receipt className="h-6 w-6" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-sm font-bold text-[#4F6F52]">
                        #{o.numeroPedido}
                      </span>
                      <span className="text-xs text-[#2F3A2F]/50">
                        {prettyStamp(o.fechaCreacion)}
                      </span>
                      {o.pago ? (
                        <Pill
                          tone={PAGO_ESTADO[o.pago.estado].tone}
                          className="!py-0.5 !text-[11px]"
                        >
                          {o.pago.estado === 'POR_COBRAR'
                            ? `Cobrar ${PAYMENT_LABEL[o.medioPago]?.toLowerCase() ?? ''}`
                            : PAGO_ESTADO[o.pago.estado].label}
                        </Pill>
                      ) : o.estadoPago === 'reembolsado' ? (
                        <Pill tone="red" className="!py-0.5 !text-[11px]">
                          Reembolsado
                        </Pill>
                      ) : o.estadoPedido === 'CANCELADO' ? null : o.estadoPago === 'pagado' ? (
                        <Pill tone="green" className="!py-0.5 !text-[11px]">
                          Pagado
                        </Pill>
                      ) : (
                        <Pill tone="amber" className="!py-0.5 !text-[11px]">
                          Cobrar {PAYMENT_LABEL[o.medioPago]?.toLowerCase() ?? ''}
                        </Pill>
                      )}
                      {remainingMs !== null && (
                        <Pill
                          tone={remainingMs <= 5 * 60 * 1000 ? 'red' : 'amber'}
                          icon={Clock}
                          className="!py-0.5 !text-[11px] font-mono"
                        >
                          {remainingMs <= 0 ? 'Por vencer' : `Expira en ${formatCountdown(remainingMs)}`}
                        </Pill>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-semibold text-[#2F3A2F]">{o.nombreCliente}</p>
                    <p className="truncate text-sm text-[#2F3A2F]/65">{summary(o)}</p>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-1.5">
                    <span className="text-lg font-extrabold text-[#2F3A2F]">{money(o.total)}</span>
                    <Pill tone={st.tone}>{st.label}</Pill>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#2F3A2F]/10 pt-3">
                  <Button variant="ghost" size="sm" onClick={() => setDetailId(o.id)}>
                    Ver detalle
                  </Button>
                  {o.estadoPedido === 'COMPLETADO' &&
                    Boolean(o.numeroFactura) &&
                    o.estadoPago?.toLowerCase() !== 'reembolsado' &&
                    real && (
                      <Button variant="secondary" size="sm" onClick={() => openCreditNote(o.id)}>
                        <RotateCcw className="h-4 w-4" /> Nota de crédito
                      </Button>
                    )}
                  {o.estadoPedido === 'PENDIENTE' && (
                    <>
                      <Button variant="danger" size="sm" onClick={() => openCancel(o.id)}>
                        Declinar
                      </Button>
                      <Button size="sm" onClick={() => openInvoice(o.id)}>
                        {acceptLabel} <ArrowRight className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                  {step && (
                    <Button size="sm" onClick={() => openAdvance(o.id)}>
                      {step.next === 'COMPLETADO' && <Camera className="h-4 w-4" />}
                      {step.label} <ArrowRight className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Receipt}
          title={q ? 'No encontramos pedidos' : 'No hay pedidos en esta vista'}
          text={
            q
              ? `Nada coincide con “${query}”.`
              : 'Cuando recibas pedidos con este estado aparecerán aquí.'
          }
        />
      )}

      {/* Detalle del pedido */}
      {detail && (
        <Modal
          wide
          onClose={() => setDetailId(null)}
          title={`Pedido #${detail.numeroPedido}`}
          subtitle={`${prettyStamp(detail.fechaCreacion)} · ${PAYMENT_LABEL[detail.medioPago] ?? 'Otro medio de pago'}`}
          footer={
            <>
              {detail.estadoPedido === 'PENDIENTE' && (
                <>
                  <Button variant="danger" onClick={() => openCancel(detail.id)}>
                    Declinar
                  </Button>
                  <Button onClick={() => openInvoice(detail.id)}>{acceptLabel}</Button>
                </>
              )}
              {canCancel(detail) && (
                <Button variant="danger" onClick={() => openCancel(detail.id)}>
                  <Ban className="h-4 w-4" /> Cancelar pedido
                </Button>
              )}
              {NEXT_ORDER_STEP[detail.estadoPedido] && (
                <Button onClick={() => openAdvance(detail.id)}>
                  {NEXT_ORDER_STEP[detail.estadoPedido]!.label}
                </Button>
              )}
              {(detail.estadoPedido === 'COMPLETADO' || detail.estadoPedido === 'CANCELADO') && (
                <Button variant="secondary" onClick={() => setDetailId(null)}>
                  Cerrar
                </Button>
              )}
            </>
          }
        >
          <div className="space-y-4 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={ORDER_STATUS[detail.estadoPedido].tone}>
                {ORDER_STATUS[detail.estadoPedido].label}
              </Pill>
              {detail.numeroFactura && (
                <Pill tone="gray" icon={FileText}>
                  Factura {detail.numeroFactura}
                </Pill>
              )}
            </div>

            <OrderProgress status={detail.estadoPedido} />

            {detail.estadoPedido === 'CANCELADO' && detail.motivoCancelacion && (
              <p className="rounded-2xl bg-[#F2D9D0]/70 p-3.5 text-sm text-[#7A3322]">
                <b>Motivo de cancelación:</b> {detail.motivoCancelacion}
              </p>
            )}

            <div className="space-y-2.5 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
              <p className="font-bold text-[#2F3A2F]">{detail.nombreCliente}</p>
              <p className="flex items-center gap-2 text-[#2F3A2F]/70">
                <FileText className="h-4 w-4 text-[#86A789]" /> {detail.identificacionCliente}
              </p>
              <p className="flex items-start gap-2 text-[#2F3A2F]/70">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#86A789]" />{' '}
                {detail.direccionEntrega}
              </p>
              {detail.notas && (
                <p className="rounded-xl bg-[#F8EBC2]/60 px-3 py-2 text-[13px] text-[#6B5410]">
                  <b>Nota del comprador:</b> {detail.notas}
                </p>
              )}
              <a
                href={`tel:${detail.telefonoCliente}`}
                className="inline-flex items-center gap-2 font-semibold text-[#4F6F52]"
              >
                <Phone className="h-4 w-4" /> {detail.telefonoCliente}
              </a>
            </div>

            <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/5">
              <ul className="divide-y divide-[#2F3A2F]/10">
                {detail.items.map((i) => (
                  <li
                    key={i.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <span className="min-w-0 text-[#2F3A2F]">
                      <b>{i.cantidad}×</b> {i.nombreProducto}
                    </span>
                    <span className="shrink-0 font-semibold text-[#2F3A2F]">
                      {money(i.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <TotalsBox order={detail} />

            {detail.historialEstados && detail.historialEstados.length > 0 && (
              <div className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
                <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                  Bitácora de trazabilidad
                </p>
                <ol className="space-y-2.5">
                  {detail.historialEstados.map((ev, idx) => (
                    <li
                      key={`${ev.estado}-${ev.fecha}-${idx}`}
                      className="flex items-start justify-between gap-3 border-b border-[#2F3A2F]/5 pb-2 text-xs last:border-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#2F3A2F]">
                          {ORDER_STATUS[ev.estado].label}{' '}
                          <span className="font-normal text-[#6B7A6B]">
                            · {formatIsoDateTime(ev.fecha)}
                          </span>
                        </p>
                        {ev.nota && <p className="mt-0.5 italic text-[#2F3A2F]/70">“{ev.nota}”</p>}
                      </div>
                      {ev.evidenciaUrl && (
                        <img
                          src={ev.evidenciaUrl}
                          alt="Evidencia de entrega"
                          className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-black/10"
                        />
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Modal para aceptar pedido (PENDIENTE → CONFIRMADO) */}
      {invoice && (
        <Modal
          wide
          onClose={() => {
            if (!submittingAdvance) setInvoiceId(null);
          }}
          title={real ? 'Aceptar pedido' : 'Aceptar pedido y emitir factura'}
          subtitle={
            real
              ? 'Verifica el pedido y envía una nota opcional al comprador al confirmar.'
              : 'Verifica los datos del cliente antes de emitir la factura electrónica (SRI).'
          }
          footer={
            <>
              <Button
                variant="secondary"
                disabled={submittingAdvance}
                onClick={() => setInvoiceId(null)}
              >
                Volver
              </Button>
              <Button
                onClick={() => void submitInvoice()}
                disabled={submittingAdvance || shortages(invoice).length > 0}
              >
                {submittingAdvance && <Loader2 className="h-4 w-4 animate-spin" />}
                {real ? 'Aceptar pedido' : 'Confirmar y generar factura'}
              </Button>
            </>
          }
        >
          <div className="space-y-4 pb-2">
            {shortages(invoice).length > 0 && (
              <div className="flex items-start gap-3 rounded-2xl bg-[#F2D9D0]/70 p-3.5 text-sm text-[#7A3322]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  No tienes stock suficiente de{' '}
                  {shortages(invoice)
                    .map((i) => `“${i.nombreProducto}”`)
                    .join(', ')}
                  . Actualiza tu inventario o declina el pedido.
                </p>
              </div>
            )}

            <div className="space-y-1 rounded-2xl bg-white p-4 text-sm ring-1 ring-black/5">
              <p className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                Datos del cliente
              </p>
              <p>
                <b>{invoice.nombreCliente}</b>
              </p>
              <p className="text-[#2F3A2F]/70">
                {invoice.identificacionCliente} · {invoice.telefonoCliente}
              </p>
              <p className="text-[#2F3A2F]/70">{invoice.direccionEntrega}</p>
            </div>

            <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/5">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#DCE8D2]/50 text-xs uppercase tracking-wide text-[#3E5C41]">
                  <tr>
                    <th className="px-4 py-2.5">Ítem</th>
                    <th className="px-2 py-2.5 text-center">Cant.</th>
                    <th className="px-2 py-2.5 text-right">P. unit.</th>
                    <th className="px-4 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2F3A2F]/10">
                  {invoice.items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2.5">{i.nombreProducto}</td>
                      <td className="px-2 py-2.5 text-center">{i.cantidad}</td>
                      <td className="px-2 py-2.5 text-right">{money(i.precioUnitario)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{money(i.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <TotalsBox order={invoice} />

            <Field
              label="Nota operativa para el comprador (opcional)"
              hint="El comprador la verá en la línea de tiempo de Mis compras."
            >
              <textarea
                rows={2}
                maxLength={500}
                value={invoiceNote}
                onChange={(e) => setInvoiceNote(e.target.value)}
                placeholder="Ej: Pedido recibido, empezaremos a alistarlo enseguida…"
                className={`${inputCls} resize-none`}
              />
            </Field>

            <p className="flex items-center gap-2 text-xs text-[#2F3A2F]/55">
              <Truck className="h-4 w-4" />
              {real
                ? 'El stock ya quedó reservado cuando el comprador hizo el pedido. Al aceptarlo pasa a “Confirmado”.'
                : 'Al confirmar, el stock se descuenta y el pedido pasa a “Confirmado”.'}
            </p>
          </div>
        </Modal>
      )}

      {/* Modal de confirmación de avance de estado y evidencia fotográfica al entregar */}
      {advancing && advancingStep && (
        <Modal
          onClose={closeAdvance}
          title={`${advancingStep.label} · #${advancing.numeroPedido}`}
          subtitle={
            requiresPhoto
              ? 'Adjunta la foto de respaldo de la entrega para completar el pedido y registrar el cobro.'
              : `El pedido de ${advancing.nombreCliente} pasará a “${ORDER_STATUS[advancingStep.next].label}”.`
          }
          footer={
            <>
              <Button variant="secondary" disabled={submittingAdvance} onClick={closeAdvance}>
                Cancelar
              </Button>
              <Button
                disabled={
                  submittingAdvance || compressingPhoto || (requiresPhoto && !evidenceDataUrl)
                }
                onClick={() => void submitAdvance()}
              >
                {submittingAdvance ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : requiresPhoto ? (
                  <Camera className="h-4 w-4" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {submittingAdvance ? 'Guardando…' : advancingStep.label}
              </Button>
            </>
          }
        >
          <div className="space-y-4 pb-2">
            <div className="flex items-center justify-between rounded-2xl bg-white p-3.5 text-sm ring-1 ring-black/5">
              <div className="min-w-0">
                <p className="truncate font-bold text-[#2F3A2F]">{advancing.nombreCliente}</p>
                <p className="truncate text-xs text-[#2F3A2F]/60">{advancing.direccionEntrega}</p>
              </div>
              <div className="shrink-0 text-right">
                <span className="block font-extrabold text-[#4F6F52]">
                  {money(advancing.total)}
                </span>
                <span className="text-[11px] text-[#6B7A6B]">
                  {PAYMENT_LABEL[advancing.medioPago] ?? advancing.medioPago}
                </span>
              </div>
            </div>

            {requiresPhoto && advancing.pago?.metodo === 'tarjeta' && (
              <p className="rounded-2xl bg-[#DCE8F2]/70 p-3 text-xs text-[#3A6490]">
                El cliente pagó con tarjeta: al confirmar la entrega se cobra el monto retenido de{' '}
                <b>{money(advancing.pago.monto)}</b>. No tienes que cobrar nada.
              </p>
            )}

            {requiresPhoto && esContraEntrega(advancing) && (
              <Field
                label="Monto cobrado al cliente ($)"
                hint={
                  advancing.pago?.pagaCon
                    ? `Paga con ${money(advancing.pago.pagaCon)}: lleva ${money(advancing.pago.cambio ?? 0)} de cambio. Si cobras otro monto, administración revisará la diferencia.`
                    : 'Si cobras un monto distinto al total, administración revisará la diferencia.'
                }
              >
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="0.01"
                  value={montoCobrado}
                  onChange={(e) => setMontoCobrado(e.target.value)}
                  className={inputCls}
                />
              </Field>
            )}

            {requiresPhoto && (
              <div className="space-y-2.5">
                <span className="block text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">
                  Foto de evidencia de entrega (obligatoria)
                </span>

                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#4F6F52]/35 bg-white p-5 text-center transition hover:border-[#4F6F52] hover:bg-[#DCE8D2]/25">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handlePhotoChange(e)}
                    className="sr-only"
                  />
                  {compressingPhoto ? (
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#4F6F52]">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Comprimiendo fotografía…
                    </div>
                  ) : evidenceDataUrl ? (
                    <div className="w-full space-y-2">
                      <img
                        src={evidenceDataUrl}
                        alt="Vista previa de evidencia de entrega"
                        className="mx-auto max-h-48 rounded-xl object-contain shadow-sm ring-1 ring-black/10"
                      />
                      <p className="text-xs font-semibold text-[#4F6F52]">
                        Foto lista ({evidenceSizeKb} KB comprimida) · Haz clic para reemplazarla
                      </p>
                    </div>
                  ) : (
                    <>
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DCE8D2] text-[#4F6F52]">
                        <Upload className="h-5 w-5" />
                      </span>
                      <span className="text-sm font-bold text-[#2F3A2F]">
                        Subir foto del paquete entregado
                      </span>
                      <span className="text-xs text-[#2F3A2F]/55">
                        JPG, PNG o WebP · Se optimiza automáticamente (máx. 800 px)
                      </span>
                    </>
                  )}
                </label>
              </div>
            )}

            <Field
              label={
                requiresPhoto
                  ? 'Observación de recepción (opcional)'
                  : 'Nota operativa para el comprador (opcional)'
              }
              hint="Quedará registrada con fecha y hora en el seguimiento del pedido."
            >
              <textarea
                rows={3}
                maxLength={500}
                value={advanceNote}
                onChange={(e) => setAdvanceNote(e.target.value)}
                placeholder={
                  requiresPhoto
                    ? 'Ej: Entregado en manos de María Elena en recepción.'
                    : 'Ej: Seleccionando productos frescos del lote de hoy…'
                }
                className={`${inputCls} resize-none`}
              />
            </Field>

            {advanceError && (
              <p
                role="alert"
                className="rounded-2xl bg-[#F2D9D0] px-4 py-3 text-xs font-semibold text-[#9A3F2A]"
              >
                {advanceError}
              </p>
            )}

            {requiresPhoto && (
              <p className="flex items-center gap-2 rounded-2xl bg-[#DCE8D2]/60 px-3.5 py-2.5 text-xs text-[#3E5C41]">
                <Clock className="h-4 w-4 shrink-0" />
                Al confirmar la entrega, el pedido queda pagado y se registra la liquidación de
                comisión de la plataforma.
              </p>
            )}
          </div>
        </Modal>
      )}

      {/* Declinar / cancelar */}
      {cancelling && (
        <Modal
          onClose={closeCancel}
          title={
            cancelling.estadoPedido === 'PENDIENTE'
              ? `Declinar pedido #${cancelling.numeroPedido}`
              : `Cancelar pedido #${cancelling.numeroPedido}`
          }
          subtitle="El comprador verá el motivo que indiques."
          footer={
            <>
              <Button variant="secondary" disabled={submittingCancel} onClick={closeCancel}>
                Volver
              </Button>
              <Button
                variant="danger"
                disabled={submittingCancel}
                onClick={() => void submitCancel()}
              >
                {submittingCancel && <Loader2 className="h-4 w-4 animate-spin" />}
                {submittingCancel ? 'Cancelando…' : 'Confirmar'}
              </Button>
            </>
          }
        >
          <div className="space-y-3 pb-2">
            <div className="flex flex-wrap gap-2">
              {CANCEL_REASONS.map((r) => (
                <button
                  key={r}
                  onClick={() => {
                    setReason(r);
                    setReasonError(false);
                  }}
                  aria-pressed={reason === r}
                  className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${
                    reason === r
                      ? 'bg-[#4F6F52] text-[#F7F3E8]'
                      : 'bg-[#DCE8D2]/60 text-[#3E5C41] hover:bg-[#DCE8D2]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <Field label="Motivo" error={reasonError ? 'Indica un motivo para continuar.' : undefined}>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError(false);
                }}
                placeholder="Escribe la razón por la que no puedes atender este pedido…"
                className={`${inputCls} resize-none`}
              />
            </Field>
            {real && (
              <p className="rounded-2xl bg-[#DCE8D2]/60 p-3.5 text-xs text-[#3E5C41]">
                Las unidades del pedido vuelven a tu inventario.
              </p>
            )}
            {cancelling.numeroFactura && (
              <p className="rounded-2xl bg-[#F8EBC2]/70 p-3.5 text-xs text-[#6B5410]">
                Este pedido ya tiene la factura <b>{cancelling.numeroFactura}</b>. Al cancelar, se
                emitirá automáticamente la Nota de Crédito electrónica correspondiente ante el SRI y
                el stock volverá a tu inventario.
              </p>
            )}
          </div>
        </Modal>
      )}
      {/* Modal de multas / penalizaciones */}
      {penalizacionesOpen && (
        <Modal
          onClose={() => setPenalizacionesOpen(false)}
          title="Multas y penalizaciones"
          subtitle="Penalizaciones registradas por pedidos no atendidos o cancelaciones tardías."
          footer={<Button onClick={() => setPenalizacionesOpen(false)}>Cerrar</Button>}
        >
          {penalizaciones.length === 0 ? (
            <p className="rounded-2xl bg-[#DCE8D2]/60 p-4 text-sm text-[#3E5C41]">
              ¡Excelente! No tienes penalizaciones registradas en tu tienda.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-2xl bg-white p-3.5 text-sm ring-1 ring-black/5">
                <span className="font-semibold text-[#2F3A2F]">Total pendiente de descuento</span>
                <span className="text-base font-extrabold text-[#B4533C]">
                  {money(totalPendienteMultas)}
                </span>
              </div>

              <ul className="max-h-80 space-y-2.5 overflow-y-auto">
                {penalizaciones.map((p) => {
                  const est = PENALIZACION_ESTADO_LABEL[p.estado];
                  return (
                    <li
                      key={p.id}
                      className="space-y-1.5 rounded-2xl bg-[#F2D9D0]/45 p-3.5 text-sm text-[#7A3322]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold">
                            Pedido #{p.numeroPedido} · {PENALIZACION_MOTIVO_LABEL[p.motivo]}
                          </p>
                          <p className="mt-0.5 text-[11px] opacity-75">
                            {formatIsoDateTime(p.fechaCreacion)}
                          </p>
                        </div>
                        <span className="shrink-0 font-extrabold">{money(Number(p.monto))}</span>
                      </div>

                      {p.detalle && <p className="text-xs leading-snug">{p.detalle}</p>}

                      <div className="pt-0.5">
                        <Pill tone={est.tone} className="!py-0.5 !text-[11px]">
                          {est.label}
                        </Pill>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Modal>
      )}

      {/* Modal de Nota de Crédito SRI */}
      {creditOrder && (
        <Modal
          onClose={() => {
            if (!submittingCredit) setCreditNoteId(null);
          }}
          title={`Nota de crédito · #${creditOrder.numeroPedido}`}
          subtitle={`Factura asociada: ${creditOrder.numeroFactura ?? '—'} · Total: ${money(creditOrder.total)}`}
          footer={
            <>
              <Button
                variant="secondary"
                disabled={submittingCredit}
                onClick={() => setCreditNoteId(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                disabled={submittingCredit}
                onClick={() => void submitCreditNote()}
              >
                {submittingCredit && <Loader2 className="h-4 w-4 animate-spin" />}
                Emitir nota de crédito
              </Button>
            </>
          }
        >
          <div className="space-y-3 pb-2">
            <p className="rounded-2xl bg-[#F8EBC2]/70 p-3.5 text-xs text-[#6B5410]">
              Esta acción genera el comprobante electrónico tipo <b>04 (Nota de Crédito)</b> ante el
              SRI por la devolución de este pedido.
            </p>
            <Field label="Motivo de la devolución">
              <textarea
                rows={3}
                maxLength={300}
                value={creditMotivo}
                onChange={(e) => {
                  setCreditMotivo(e.target.value);
                  setCreditError(null);
                }}
                placeholder="Ej: Devolución de producto por inconformidad del cliente."
                className={`${inputCls} resize-none`}
              />
            </Field>
            {creditError && (
              <p
                role="alert"
                className="rounded-2xl bg-[#F2D9D0] px-4 py-3 text-xs font-semibold text-[#9A3F2A]"
              >
                {creditError}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
