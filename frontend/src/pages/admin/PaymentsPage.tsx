import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, RefreshCw, Scale, ShieldCheck } from 'lucide-react';
import { adminService, type AdminPago } from '../../services/admin.service';
import { PAGO_ESTADO, type EstadoPagoDetalle } from '../../components/pagos';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  FeedbackBanner,
  LoadingState,
  Modal,
  PageHeading,
  Pill,
  StatCard,
} from './components/ui';
import { extractErrorMessage, money } from './components/utils';

type Filtro = 'TODOS' | 'POR_RESOLVER' | 'RETENIDOS' | 'CONCILIADOS' | 'SIN_COBRO';

const FILTROS: { id: Filtro; label: string; estados: EstadoPagoDetalle[] }[] = [
  { id: 'TODOS', label: 'Todos', estados: [] },
  { id: 'POR_RESOLVER', label: 'Por resolver', estados: ['CON_DIFERENCIA', 'EN_VERIFICACION'] },
  { id: 'RETENIDOS', label: 'Retenidos / por cobrar', estados: ['AUTORIZADO', 'POR_COBRAR', 'CAPTURADO', 'COBRADO'] },
  { id: 'CONCILIADOS', label: 'Conciliados', estados: ['CONCILIADO', 'REEMBOLSADO'] },
  { id: 'SIN_COBRO', label: 'Sin cobro', estados: ['LIBERADO', 'ANULADO', 'RECHAZADO'] },
];

const METODO: Record<string, string> = {
  tarjeta: 'Tarjeta (simulada)',
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
};

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });

/** Conciliación de pagos (User Flows v2, diagrama 4.2). */
const PaymentsPage = () => {
  const [pagos, setPagos] = useState<AdminPago[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [detalle, setDetalle] = useState<AdminPago | null>(null);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      setPagos(await adminService.getPagos());
    } catch (e) {
      setError(extractErrorMessage(e, 'No se pudieron cargar los pagos.'));
    } finally {
      setCargando(false);
    }
  }, []);

  // Carga inicial con .then (sin setState síncrono en el efecto); "Actualizar" usa cargar().
  useEffect(() => {
    let cancelado = false;
    adminService
      .getPagos()
      .then((data) => {
        if (!cancelado) setPagos(data);
      })
      .catch((e) => {
        if (!cancelado) setError(extractErrorMessage(e, 'No se pudieron cargar los pagos.'));
      })
      .finally(() => {
        if (!cancelado) setCargando(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const contar = (f: (typeof FILTROS)[number]) =>
    f.estados.length ? pagos.filter((p) => f.estados.includes(p.estado)).length : pagos.length;
  const estadosFiltro = FILTROS.find((f) => f.id === filtro)!.estados;
  const lista = estadosFiltro.length ? pagos.filter((p) => estadosFiltro.includes(p.estado)) : pagos;

  const resumen = useMemo(() => {
    const suma = (estados: EstadoPagoDetalle[], campo: (p: AdminPago) => number) =>
      pagos.filter((p) => estados.includes(p.estado)).reduce((acc, p) => acc + campo(p), 0);
    return {
      retenido: suma(['AUTORIZADO'], (p) => p.monto),
      porCobrar: suma(['POR_COBRAR'], (p) => p.monto),
      conciliado: suma(['CONCILIADO'], (p) => (p.metodo === 'tarjeta' ? p.montoCapturado : (p.montoCobrado ?? p.monto)) - p.montoReembolsado),
      porResolver: pagos.filter((p) => p.estado === 'CON_DIFERENCIA' || p.estado === 'EN_VERIFICACION').length,
    };
  }, [pagos]);

  const conciliar = async () => {
    if (!detalle) return;
    if (nota.trim().length < 5) {
      setError('Explica cómo se resolvió la diferencia (mínimo 5 caracteres).');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await adminService.conciliarPago(detalle.id, nota.trim());
      setAviso(`Pago del pedido ${detalle.numeroPedido ?? ''} conciliado.`);
      setDetalle(null);
      await cargar();
    } catch (e) {
      setError(extractErrorMessage(e, 'No se pudo conciliar el pago.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeading
        title="Pagos y conciliación"
        subtitle="Cada pedido termina con una acción financiera: cobrar al entregar, liberar la retención al cancelar o conciliar el efectivo. Proveedor: simulado (modo prueba)."
        action={(
          <Button variant="secondary" onClick={() => void cargar()} disabled={cargando}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
        )}
      />

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {aviso && <FeedbackBanner type="success" message={aviso} onDismiss={() => setAviso(null)} />}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={CreditCard} label="Retenido en tarjetas" value={money(resumen.retenido)} hint="Se cobra al entregar" />
        <StatCard icon={Scale} label="Por cobrar contra entrega" value={money(resumen.porCobrar)} />
        <StatCard icon={CheckCircle2} label="Conciliado" value={money(resumen.conciliado)} accent />
        <StatCard icon={AlertTriangle} label="Por resolver" value={resumen.porResolver} hint="Diferencias y verificaciones" />
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {FILTROS.map((f) => (
          <Chip key={f.id} active={filtro === f.id} onClick={() => setFiltro(f.id)} count={contar(f)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {cargando ? (
        <LoadingState label="Cargando pagos…" />
      ) : lista.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No hay pagos en este filtro" text="Los pagos aparecen cuando un comprador confirma un pedido." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-[#F7F5EC] text-xs uppercase tracking-wide text-[#6B7A6B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Pedido</th>
                <th className="px-4 py-3 font-semibold">Método</th>
                <th className="px-4 py-3 font-semibold">Estado del pago</th>
                <th className="px-4 py-3 text-right font-semibold">Monto</th>
                <th className="px-4 py-3 font-semibold">Actualizado</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2F3A2F]/5">
              {lista.map((p) => (
                <tr key={p.id} className="hover:bg-[#F7F5EC]/60">
                  <td className="px-4 py-3">
                    <span className="font-mono font-bold text-[#4A6B4E]">{p.numeroPedido ?? 'Sin pedido'}</span>
                    {!p.numeroPedido && (
                      <span className="block text-[11px] text-[#2F3A2F]/50">Intento {p.intento} del checkout</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#2F3A2F]/80">{METODO[p.metodo] ?? p.metodo}</td>
                  <td className="px-4 py-3">
                    <Pill tone={PAGO_ESTADO[p.estado].tone}>{PAGO_ESTADO[p.estado].label}</Pill>
                    {p.estado === 'CON_DIFERENCIA' && p.diferencia !== null && (
                      <span className="ml-2 text-xs font-bold text-[#9A3F2A]">
                        {p.diferencia > 0 ? '+' : '-'}{money(Math.abs(p.diferencia))}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-[#2F3A2F]">{money(p.monto)}</td>
                  <td className="px-4 py-3 text-xs text-[#2F3A2F]/60">{fecha(p.fechaActualizacion)}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant={p.estado === 'CON_DIFERENCIA' ? 'primary' : 'secondary'}
                      onClick={() => {
                        setDetalle(p);
                        setNota('');
                      }}
                    >
                      {p.estado === 'CON_DIFERENCIA' ? 'Resolver' : 'Ver'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {detalle && (
        <Modal
          wide
          title={`Pago ${detalle.numeroPedido ? `del pedido ${detalle.numeroPedido}` : 'sin pedido'}`}
          subtitle={PAGO_ESTADO[detalle.estado].ayuda}
          onClose={() => setDetalle(null)}
          locked={guardando}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setDetalle(null)} disabled={guardando}>
                Cerrar
              </Button>
              {detalle.estado === 'CON_DIFERENCIA' && (
                <Button onClick={() => void conciliar()} disabled={guardando}>
                  <CheckCircle2 className="h-4 w-4" /> {guardando ? 'Conciliando…' : 'Marcar como resuelto'}
                </Button>
              )}
            </>
          )}
        >
          <div className="space-y-4 pb-2">
            <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-[#FFFFFF] p-4 text-sm ring-1 ring-black/5 sm:grid-cols-3">
              <div><dt className="text-xs text-[#6B7A6B]">Método</dt><dd className="font-semibold">{METODO[detalle.metodo] ?? detalle.metodo}</dd></div>
              <div><dt className="text-xs text-[#6B7A6B]">Monto</dt><dd className="font-semibold">{money(detalle.monto)}</dd></div>
              {detalle.metodo === 'tarjeta' ? (
                <div><dt className="text-xs text-[#6B7A6B]">Capturado</dt><dd className="font-semibold">{money(detalle.montoCapturado)}</dd></div>
              ) : (
                <div><dt className="text-xs text-[#6B7A6B]">Cobrado</dt><dd className="font-semibold">{detalle.montoCobrado !== null ? money(detalle.montoCobrado) : '—'}</dd></div>
              )}
              {detalle.diferencia !== null && detalle.diferencia !== 0 && (
                <div><dt className="text-xs text-[#6B7A6B]">Diferencia</dt><dd className="font-semibold text-[#9A3F2A]">{detalle.diferencia > 0 ? '+' : '-'}{money(Math.abs(detalle.diferencia))}</dd></div>
              )}
              {detalle.pagaCon !== null && (
                <div><dt className="text-xs text-[#6B7A6B]">Paga con / cambio</dt><dd className="font-semibold">{money(detalle.pagaCon)} / {money(detalle.cambio ?? 0)}</dd></div>
              )}
              {detalle.montoReembolsado > 0 && (
                <div><dt className="text-xs text-[#6B7A6B]">Reembolsado</dt><dd className="font-semibold">{money(detalle.montoReembolsado)}</dd></div>
              )}
              {detalle.referenciaProveedor && (
                <div className="col-span-2"><dt className="text-xs text-[#6B7A6B]">Referencia del proveedor</dt><dd className="font-mono text-xs">{detalle.referenciaProveedor}</dd></div>
              )}
              {detalle.motivoRechazo && (
                <div className="col-span-2 sm:col-span-3"><dt className="text-xs text-[#6B7A6B]">Motivo del rechazo</dt><dd>{detalle.motivoRechazo}</dd></div>
              )}
            </dl>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">Historial del pago</p>
              <ol className="space-y-2">
                {detalle.historial.map((h, i) => (
                  <li key={`${h.estado}-${i}`} className="flex gap-3 rounded-2xl bg-[#FFFFFF] p-3 text-sm ring-1 ring-black/5">
                    <Pill tone={PAGO_ESTADO[h.estado].tone} className="h-fit">{PAGO_ESTADO[h.estado].label}</Pill>
                    <div className="min-w-0">
                      <p className="text-xs text-[#2F3A2F]/55">{fecha(h.fecha)}</p>
                      {h.nota && <p className="text-[#2F3A2F]/85">{h.nota}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {detalle.estado === 'CON_DIFERENCIA' && (
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">
                  ¿Cómo se resolvió la diferencia?
                </span>
                <textarea
                  rows={3}
                  maxLength={300}
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  placeholder="Ej: El vendedor depositó los $0,50 faltantes."
                  className="w-full resize-none rounded-2xl bg-[#FFFFFF] p-3 text-sm ring-1 ring-black/10 focus:outline-none focus:ring-2 focus:ring-[#4A6B4E]"
                />
              </label>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};

export default PaymentsPage;
