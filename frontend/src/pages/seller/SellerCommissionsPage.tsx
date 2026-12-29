import { useEffect, useState } from 'react';
import { BadgeCheck, Clock, Download, FileCheck2 } from 'lucide-react';
import {
  sellerApi,
  type ResumenComisiones,
  type SellerComision,
} from './services/sellerApi';

const money = (n: number) => `$${Number(n).toFixed(2)}`;
const fmtFecha = (iso: string) =>
  new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );

export const SellerCommissionsPage = () => {
  const [resumen, setResumen] = useState<ResumenComisiones | null>(null);
  const [items, setItems] = useState<SellerComision[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await sellerApi.getComisiones();
        setResumen(data.resumen);
        setItems(data.items ?? []);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Error cargando liquidaciones.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const descargarBlob = async (
    obtenerBlob: () => Promise<Blob>,
    filename: string,
    key: string,
  ) => {
    setBusyId(key);
    setError(null);
    try {
      const blob = await obtenerBlob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Error al descargar el PDF.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return <p className="py-12 text-center text-sm text-[#6B7A6B]">Cargando liquidaciones…</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-extrabold text-[#2F3A2F]">Liquidaciones y comisiones</h2>
        <p className="mt-1 text-sm text-[#6B7A6B]">
          Consulta los descuentos por comisión de plataforma y descarga tus comprobantes.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl bg-[#F2D9D0] px-4 py-3 text-sm text-[#9A3F2A]">{error}</div>
      )}

      {resumen && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <p className="text-xs font-semibold text-[#6B7A6B]">Venta bruta</p>
            <p className="mt-1 text-xl font-extrabold text-[#2F3A2F]">
              {money(resumen.totalBrutoVendido)}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <p className="text-xs font-semibold text-[#6B7A6B]">Comisiones BigBan</p>
            <p className="mt-1 text-xl font-extrabold text-[#4F6F52]">
              -{money(resumen.totalComisiones)}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <p className="text-xs font-semibold text-[#6B7A6B]">Pendiente de liquidar</p>
            <p className="mt-1 text-xl font-extrabold text-[#7A5A12]">
              {money(resumen.totalPendiente)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#DCE8D2]/70 p-4 ring-1 ring-black/5">
            <p className="text-xs font-semibold text-[#355238]">Neto ya liquidado</p>
            <p className="mt-1 text-xl font-extrabold text-[#2F3A2F]">
              {money(resumen.totalLiquidado)}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-4 ring-1 ring-black/5">
            <p className="text-xs font-semibold text-[#6B7A6B]">Multas pendientes</p>
            <p
              className={`mt-1 text-xl font-extrabold ${
                Number(resumen.totalPenalizacionesPendientes ?? 0) > 0
                  ? 'text-[#991B1B]'
                  : 'text-[#2F3A2F]'
              }`}
            >
              {money(resumen.totalPenalizacionesPendientes ?? 0)}
            </p>
            {Number(resumen.totalPenalizacionesAplicadas ?? 0) > 0 && (
              <p className="mt-0.5 text-[11px] text-[#6B7A6B]">
                Ya descontado: {money(resumen.totalPenalizacionesAplicadas ?? 0)}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-black/5">
        {items.length === 0 ? (
          <p className="py-12 text-center text-sm text-[#6B7A6B]">
            Todavía no tienes liquidaciones registradas.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#DCE8D2]/60 text-xs uppercase text-[#355238]">
                <tr>
                  <th className="px-4 py-3">Comprobante</th>
                  <th className="px-4 py-3">Pedido</th>
                  <th className="px-4 py-3 text-right">Venta bruta</th>
                  <th className="px-4 py-3 text-right">Comisión</th>
                  <th className="px-4 py-3 text-right">Multas</th>
                  <th className="px-4 py-3 text-right">Neto</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">Documentos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2F3A2F]/10">
                {items.map((it) => {
                  const liquidado = it.estadoLiquidacion === 'LIQUIDADO';
                  return (
                    <tr key={it.id} className="hover:bg-[#F7F3E8]/50">
                      <td className="px-4 py-3">
                        <p className="font-mono font-bold text-[#2F3A2F]">
                          {it.numeroFacturaPlataforma}
                        </p>
                        <p className="text-xs text-[#6B7A6B]">{fmtFecha(it.fechaEmision)}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[#2F3A2F]">
                        #{it.numeroPedido}
                      </td>
                      <td className="px-4 py-3 text-right">{money(it.montoBrutoPedido)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-[#4F6F52]">
                        -{money(it.montoComision)} ({it.porcentajeComision}%)
                      </td>
                      <td className="px-4 py-3 text-right">
                        {Number(it.montoPenalizaciones ?? 0) > 0 ? (
                          <span className="font-semibold text-[#991B1B]">
                            -{money(it.montoPenalizaciones ?? 0)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#6B7A6B]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-[#2F3A2F]">
                        {money(it.montoNetoComercio)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                            liquidado
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {liquidado ? (
                            <BadgeCheck className="h-3.5 w-3.5" />
                          ) : (
                            <Clock className="h-3.5 w-3.5" />
                          )}
                          {liquidado ? 'Liquidado' : 'Pendiente'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={busyId === `pdf-${it.id}`}
                            onClick={() =>
                              void descargarBlob(
                                () => sellerApi.descargarPdfComision(it.id),
                                `comision-${it.numeroFacturaPlataforma}.pdf`,
                                `pdf-${it.id}`,
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F7F3E8] px-3 py-1.5 text-xs font-semibold text-[#2F3A2F] ring-1 ring-black/10 transition hover:bg-[#DCE8D2]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF Interno
                          </button>

                          {it.sriEstado === 'AUTORIZADA' && it.facturaSriId && (
                            <button
                              type="button"
                              disabled={busyId === `sri-${it.id}`}
                              onClick={() =>
                                void descargarBlob(
                                  () => sellerApi.descargarRideComision(it.id),
                                  `RIDE-COM-${it.sriNumeroFactura ?? it.numeroFacturaPlataforma}.pdf`,
                                  `sri-${it.id}`,
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6F52] px-3 py-1.5 text-xs font-semibold text-[#F7F3E8] transition hover:bg-[#3d5740]"
                            >
                              <FileCheck2 className="h-3.5 w-3.5" />
                              RIDE (SRI)
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};