import { useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Download, FilePlus2, FileText, Percent, Plus, Receipt, Trash2, Wallet } from 'lucide-react';
import { useSeller } from './sellerContext';
import { Button, Card, Chip, EmptyState, Field, Modal, PageHeading, Pill, SectionTitle, StatCard } from '../../components/ui';
import { ORDER_STATUS, PAYMENT_LABEL, dateKey, daysFromNow, inputCls, money, prettyStamp, round2 } from '../../components/utils';
import { type TipoIdentificacionSri, CONSUMIDOR_FINAL_ID, CONSUMIDOR_FINAL_MAX_TOTAL, validateSriIdentification } from '../utils/ecuadorIdValidator';


// Marca de orden de bytes para que Excel abra bien las tildes
const BOM = String.fromCharCode(0xfeff);

type Period = '7' | '30' | 'TODO';

const PERIODS: { id: Period; label: string }[] = [
  { id: '7', label: 'Últimos 7 días' },
  { id: '30', label: 'Últimos 30 días' },
  { id: 'TODO', label: 'Todo' },
];

interface DraftLine {
  productId: string;
  cantidad: number;
}

export const SellerSalesPage = () => {
  const { orders, products, plan, profile, notify } = useSeller();
  const [period, setPeriod] = useState<Period>('30');

  // Estado del modal de emisión SRI
  const [sriOpen, setSriOpen] = useState(false);
  const [tipoId, setTipoId] = useState<TipoIdentificacionSri>('05');
  const [identificacion, setIdentificacion] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [medioPago, setMedioPago] = useState('01');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [formError, setFormError] = useState('');

  // Una venta cuenta cuando el pedido fue aceptado y facturado (y no se canceló después)
  const since = period === 'TODO' ? '' : dateKey(daysFromNow(-(Number(period) - 1)));
  const invoiced = orders
    .filter((o) => o.numeroFactura && o.estadoPedido !== 'CANCELADO' && o.fechaCreacion.slice(0, 10) >= since)
    .sort((a, b) => b.fechaCreacion.localeCompare(a.fechaCreacion));

  const sum = (pick: (o: (typeof invoiced)[number]) => number) => round2(invoiced.reduce((s, o) => s + pick(o), 0));
  const subtotal = sum((o) => o.subtotal);
  const iva = sum((o) => o.montoIva);
  const shipping = sum((o) => o.costoEnvio);
  const commission = round2(subtotal * (plan.comisionPorcentaje / 100));
  const net = round2(subtotal - commission);

  const byPayment = invoiced.reduce<Record<string, { count: number; total: number }>>((acc, o) => {
    const cur = acc[o.medioPago] ?? { count: 0, total: 0 };
    acc[o.medioPago] = { count: cur.count + 1, total: round2(cur.total + o.total) };
    return acc;
  }, {});

  const availableProducts = products.filter((p) => p.estado === 'PUBLICADO');

  const openSriModal = () => {
    setTipoId('05');
    setIdentificacion('');
    setRazonSocial('');
    setMedioPago('01');
    setLines(availableProducts[0] ? [{ productId: availableProducts[0].id, cantidad: 1 }] : []);
    setFormError('');
    setSriOpen(true);
  };

  const handleTipoIdChange = (next: TipoIdentificacionSri) => {
    setTipoId(next);
    setFormError('');
    if (next === '07') {
      setIdentificacion(CONSUMIDOR_FINAL_ID);
      setRazonSocial('CONSUMIDOR FINAL');
    } else {
      if (identificacion === CONSUMIDOR_FINAL_ID) setIdentificacion('');
      if (razonSocial === 'CONSUMIDOR FINAL') setRazonSocial('');
    }
  };

  // Cálculo SRI desglosado por tarifa (0% vs 15%)
  const sriTotals = lines.reduce(
    (acc, line) => {
      const prod = products.find((p) => p.id === line.productId);
      if (!prod || line.cantidad <= 0) return acc;
      const lineSub = round2(prod.precio * line.cantidad);
      const tarifa = prod.tarifaIva ?? 15;
      if (tarifa === 0) {
        acc.sub0 = round2(acc.sub0 + lineSub);
      } else {
        acc.sub15 = round2(acc.sub15 + lineSub);
        acc.iva15 = round2(acc.iva15 + lineSub * 0.15);
      }
      return acc;
    },
    { sub0: 0, sub15: 0, iva15: 0 },
  );
  const sriTotal = round2(sriTotals.sub0 + sriTotals.sub15 + sriTotals.iva15);
  const idValidationError = identificacion ? validateSriIdentification(tipoId, identificacion) : null;
  const exceedsConsumidorFinal = tipoId === '07' && sriTotal > CONSUMIDOR_FINAL_MAX_TOTAL;

  const submitSri = (e: FormEvent) => {
    e.preventDefault();
    const idErr = validateSriIdentification(tipoId, identificacion);
    if (idErr) { setFormError(idErr); return; }
    if (!razonSocial.trim()) { setFormError('Ingresa el nombre o razón social del cliente.'); return; }
    if (!lines.length || sriTotal <= 0) { setFormError('Agrega al menos un producto con cantidad válida.'); return; }
    if (exceedsConsumidorFinal) {
      setFormError(`Consumidor Final no puede superar ${money(CONSUMIDOR_FINAL_MAX_TOTAL)} (Art. 217 RLRTI).`);
      return;
    }
    notify(`Validación SRI correcta (${money(sriTotal)}). Comprobante listo para firmar.`);
    setSriOpen(false);
  };

  const exportCsv = () => {
    const rows = [
      ['Factura', 'Pedido', 'Fecha', 'Cliente', 'Identificación', 'Subtotal', 'IVA 15%', 'Envío', 'Total', 'Medio de pago', 'Estado'],
      ...invoiced.map((o) => [
        o.numeroFactura, o.numeroPedido, o.fechaCreacion, o.nombreCliente, o.identificacionCliente,
        o.subtotal.toFixed(2), o.montoIva.toFixed(2), o.costoEnvio.toFixed(2), o.total.toFixed(2),
        PAYMENT_LABEL[o.medioPago] ?? o.medioPago, ORDER_STATUS[o.estadoPedido].label,
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([BOM, csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `ventas-${profile.establecimiento}-${profile.puntoEmision}-${dateKey(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Reporte descargado.');
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeading
        title="Ventas y facturas"
        subtitle="Resumen de lo que has vendido, la comisión de la plataforma y las facturas electrónicas emitidas."
        action={(
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={exportCsv} disabled={!invoiced.length}><Download className="h-4 w-4" /> Descargar CSV</Button>
            <Button onClick={openSriModal}><FilePlus2 className="h-4 w-4" /> Emitir factura SRI</Button>
          </div>
        )}
      />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        {PERIODS.map((p) => <Chip key={p.id} active={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</Chip>)}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard icon={Wallet} label="Ventas (sin IVA)" value={money(subtotal)} hint={`${invoiced.length} factura${invoiced.length === 1 ? '' : 's'}`} />
        <StatCard icon={Percent} label={`Comisión ${plan.comisionPorcentaje}%`} value={money(commission)} hint="Cobrada por la plataforma" />
        <StatCard icon={Receipt} label="IVA cobrado" value={money(iva)} hint="Se declara al SRI" />
        <StatCard icon={Wallet} label="Neto a recibir" value={money(net)} hint={shipping ? `+ ${money(shipping)} de envíos` : 'Ventas menos comisión'} accent />
      </div>

      {invoiced.length ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="overflow-hidden lg:col-span-2">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-[#DCE8D2]/50 text-xs uppercase tracking-wide text-[#3E5C41]">
                  <tr>
                    <th className="px-5 py-3">Factura</th>
                    <th className="px-3 py-3">Cliente</th>
                    <th className="px-3 py-3">Fecha</th>
                    <th className="px-3 py-3">Estado</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2F3A2F]/10">
                  {invoiced.map((o) => (
                    <tr key={o.id} className="transition hover:bg-[#F7F3E8]/60">
                      <td className="px-5 py-3.5">
                        <p className="flex items-center gap-1.5 font-mono text-[13px] font-bold text-[#4F6F52]"><FileText className="h-4 w-4" /> {o.numeroFactura}</p>
                        <p className="mt-0.5 text-xs text-[#2F3A2F]/50">Pedido #{o.numeroPedido}</p>
                      </td>
                      <td className="px-3 py-3.5 text-[#2F3A2F]">{o.nombreCliente}</td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-[#2F3A2F]/60">{prettyStamp(o.fechaCreacion)}</td>
                      <td className="px-3 py-3.5"><Pill tone={ORDER_STATUS[o.estadoPedido].tone}>{ORDER_STATUS[o.estadoPedido].label}</Pill></td>
                      <td className="px-5 py-3.5 text-right font-extrabold text-[#2F3A2F]">{money(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="h-fit p-5 sm:p-6">
            <SectionTitle>Por medio de pago</SectionTitle>
            <ul className="space-y-3">
              {Object.entries(byPayment).map(([code, v]) => (
                <li key={code} className="flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-bold text-[#2F3A2F]">{PAYMENT_LABEL[code] ?? 'Otro'}</p>
                    <p className="text-xs text-[#2F3A2F]/55">{v.count} pedido{v.count === 1 ? '' : 's'}</p>
                  </div>
                  <span className="font-extrabold text-[#4F6F52]">{money(v.total)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-[#2F3A2F]/10 pt-3 text-xs leading-relaxed text-[#2F3A2F]/55">
              Emisión desde el establecimiento {profile.establecimiento}, punto {profile.puntoEmision}. La comisión se calcula sobre el subtotal sin IVA.
            </p>
          </Card>
        </div>
      ) : (
        <EmptyState icon={Receipt} title="Sin ventas en este periodo" text="Cuando aceptes pedidos y se emitan sus facturas, las verás aquí." />
      )}

      {sriOpen && (
        <Modal
          wide
          onClose={() => setSriOpen(false)}
          title="Nueva factura electrónica (SRI)"
          subtitle={`Establecimiento ${profile.establecimiento} · Punto de emisión ${profile.puntoEmision}`}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setSriOpen(false)}>Cancelar</Button>
              <Button type="submit" form="sri-invoice-form" disabled={Boolean(idValidationError) || exceedsConsumidorFinal}>
                Emitir comprobante
              </Button>
            </>
          )}
        >
          <form id="sri-invoice-form" noValidate onSubmit={submitSri} className="space-y-4 pb-3">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo de identificación (SRI)">
                <select value={tipoId} onChange={(e) => handleTipoIdChange(e.target.value as TipoIdentificacionSri)} className={inputCls}>
                  <option value="05">05 — Cédula</option>
                  <option value="04">04 — RUC</option>
                  <option value="06">06 — Pasaporte</option>
                  <option value="07">07 — Consumidor Final (máx. $50.00)</option>
                </select>
              </Field>
              <Field label="Número de identificación" error={idValidationError || undefined}>
                <input
                  value={identificacion}
                  readOnly={tipoId === '07'}
                  onChange={(e) => { setIdentificacion(e.target.value); setFormError(''); }}
                  placeholder={tipoId === '04' ? '13 dígitos (ej: 0102030405001)' : '10 dígitos'}
                  className={`${inputCls} ${tipoId === '07' ? 'cursor-not-allowed text-[#2F3A2F]/60' : ''}`}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre / Razón social">
                <input
                  value={razonSocial}
                  readOnly={tipoId === '07'}
                  onChange={(e) => { setRazonSocial(e.target.value); setFormError(''); }}
                  placeholder="Nombre del comprador"
                  className={`${inputCls} ${tipoId === '07' ? 'cursor-not-allowed text-[#2F3A2F]/60' : ''}`}
                />
              </Field>
              <Field label="Forma de pago (SRI)">
                <select value={medioPago} onChange={(e) => setMedioPago(e.target.value)} className={inputCls}>
                  <option value="01">01 — Sin utilización del sistema financiero</option>
                  <option value="19">19 — Tarjeta de crédito</option>
                  <option value="20">20 — Otros con utilización del sistema financiero</option>
                </select>
              </Field>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">Detalle de productos</p>
                {availableProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLines((prev) => [...prev, { productId: availableProducts[0].id, cantidad: 1 }])}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#4F6F52] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" /> Agregar ítem
                  </button>
                )}
              </div>

              {lines.map((line, idx) => {
                const selectedProd = availableProducts.find((p) => p.id === line.productId);
                const lineSubtotal = selectedProd ? round2(selectedProd.precio * line.cantidad) : 0;
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <div className="min-w-0 flex-1 rounded-2xl bg-white px-3.5 py-2.5 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4F6F52]">
                      <select
                        value={line.productId}
                        onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, productId: e.target.value } : l)))}
                        aria-label="Producto"
                        className={inputCls}
                      >
                        {availableProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nombre} ({money(p.precio)} · IVA {p.tarifaIva ?? 15}%)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="w-20 shrink-0 rounded-2xl bg-white px-2.5 py-2.5 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4F6F52]">
                      <input
                        type="number"
                        min="1"
                        value={line.cantidad}
                        onChange={(e) => setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, cantidad: Math.max(1, parseInt(e.target.value, 10) || 1) } : l)))}
                        aria-label="Cantidad"
                        className={`${inputCls} text-center font-semibold`}
                      />
                    </div>

                    <span className="w-16 shrink-0 text-right text-xs font-extrabold text-[#4F6F52]">
                      {money(lineSubtotal)}
                    </span>

                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Quitar ítem"
                        className="shrink-0 rounded-xl p-2 text-[#B4533C] hover:bg-[#F2D9D0]/60"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {exceedsConsumidorFinal && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#F2D9D0]/80 p-3.5 text-xs leading-relaxed text-[#7A3322]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  El total ({money(sriTotal)}) supera el límite legal de <b>{money(CONSUMIDOR_FINAL_MAX_TOTAL)}</b> para <b>Consumidor Final</b>. Selecciona Cédula, RUC o Pasaporte para emitir esta factura.
                </p>
              </div>
            )}

            <div className="space-y-1 rounded-2xl bg-[#F7F3E8] p-3.5 text-xs text-[#2F3A2F]/80">
              <div className="flex justify-between"><span>Subtotal 0% (Art. 55 LRTI):</span><b>{money(sriTotals.sub0)}</b></div>
              <div className="flex justify-between"><span>Subtotal 15%:</span><b>{money(sriTotals.sub15)}</b></div>
              <div className="flex justify-between"><span>IVA 15%:</span><b>{money(sriTotals.iva15)}</b></div>
              <div className="flex justify-between border-t border-[#2F3A2F]/10 pt-1.5 text-sm font-extrabold text-[#4F6F52]">
                <span>Total a facturar:</span><span>{money(sriTotal)}</span>
              </div>
            </div>

            {formError && <p className="text-xs font-semibold text-[#B4533C]">{formError}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
};