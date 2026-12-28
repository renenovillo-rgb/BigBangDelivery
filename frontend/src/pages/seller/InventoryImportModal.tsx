import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import { Download, FileSpreadsheet, FileText, Upload, X } from 'lucide-react';
import { Button, Modal } from '../../components/ui';
import { dateKey } from '../../components/utils';

const MAX_CSV_BYTES = 2 * 1024 * 1024;
const MAX_XLSX_BYTES = 5 * 1024 * 1024;

/** Columnas del CSV, en el orden de la plantilla. Debe coincidir con importarProductosCsv del backend. */
const COLUMNAS: { nombre: string; requerida: string; ejemplo: string }[] = [
  { nombre: 'tipo', requerida: 'Siempre', ejemplo: 'PERECIBLE, NO_PERECIBLE o SERVICIO' },
  { nombre: 'nombre', requerida: 'Siempre', ejemplo: 'Queso fresco 500 g (máx. 150)' },
  { nombre: 'descripcion', requerida: 'Siempre', ejemplo: 'Texto libre (máx. 1000)' },
  { nombre: 'precio', requerida: 'Siempre', ejemplo: 'Sin IVA: 4.50 o 4,50' },
  { nombre: 'tarifa_iva', requerida: 'Opcional', ejemplo: '0 o 15 (vacío = 15)' },
  { nombre: 'categoria', requerida: 'Opcional', ejemplo: 'Nombre de una categoría activa (vacío = General)' },
  { nombre: 'stock', requerida: 'Productos', ejemplo: 'Entero ≥ 0' },
  { nombre: 'unidad_medida', requerida: 'Productos', ejemplo: 'unidad, kg, litro…' },
  { nombre: 'fecha_caducidad', requerida: 'Perecibles', ejemplo: 'AAAA-MM-DD, no vencida' },
  { nombre: 'condiciones_almacenamiento', requerida: 'Perecibles', ejemplo: 'Refrigerado entre 2 °C y 6 °C' },
  { nombre: 'duracion_servicio', requerida: 'Servicios', ejemplo: '2 horas' },
  { nombre: 'modalidad_servicio', requerida: 'Servicios', ejemplo: 'PRESENCIAL, A_DOMICILIO o VIRTUAL' },
  { nombre: 'cupos_diarios', requerida: 'Servicios', ejemplo: 'Entero ≥ 1' },
  { nombre: 'imagen_url', requerida: 'Opcional', ejemplo: 'https://…' },
];

const csvCampo = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Plantilla con un ejemplo de cada tipo; la fecha de caducidad de ejemplo siempre es futura. */
const plantillaCsv = () => {
  const enUnMes = new Date();
  enUnMes.setDate(enUnMes.getDate() + 30);
  const filas: Record<string, string>[] = [
    {
      tipo: 'PERECIBLE', nombre: 'Yogurt artesanal de mora 500 ml', descripcion: 'Yogurt natural endulzado con panela.',
      precio: '3.50', tarifa_iva: '0', stock: '20', unidad_medida: 'botella', fecha_caducidad: dateKey(enUnMes),
      condiciones_almacenamiento: 'Mantener refrigerado entre 2 °C y 6 °C',
    },
    {
      tipo: 'NO_PERECIBLE', nombre: 'Café molido orgánico 500 g', descripcion: 'Tueste medio de altura, cultivado en Loja.',
      precio: '8.50', tarifa_iva: '15', stock: '35', unidad_medida: 'funda',
    },
    {
      tipo: 'SERVICIO', nombre: 'Mantenimiento preventivo de laptop', descripcion: 'Limpieza interna, cambio de pasta térmica y revisión.',
      precio: '25', tarifa_iva: '15', duracion_servicio: '2 horas', modalidad_servicio: 'PRESENCIAL', cupos_diarios: '4',
    },
  ];
  const encabezado = COLUMNAS.map((c) => c.nombre);
  const lineas = [encabezado.join(','), ...filas.map((f) => encabezado.map((c) => csvCampo(f[c] ?? '')).join(','))];
  // BOM para que Excel abra bien las tildes
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
};

const descargarPlantillaCsv = () => {
  const url = URL.createObjectURL(new Blob([plantillaCsv()], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plantilla-inventario.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const tamano = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`);

/** Valida extensión y tamaño; devuelve el mensaje de error o null. */
const validarArchivo = (file: File): string | null => {
  const nombre = file.name.toLowerCase();
  if (nombre.endsWith('.csv')) return file.size > MAX_CSV_BYTES ? 'El CSV supera los 2 MB.' : null;
  if (nombre.endsWith('.xlsx')) return file.size > MAX_XLSX_BYTES ? 'El Excel supera los 5 MB.' : null;
  return 'Selecciona un archivo .csv (o .xlsx con la plantilla de Excel).';
};

/**
 * Panel para cargar inventario desde archivo: muestra el formato aceptado, ofrece las
 * plantillas y sube el archivo elegido. Lo importado queda en revisión del administrador.
 */
export const InventoryImportModal = ({ importing, downloadingExcel, onImport, onDownloadExcel, onClose }: {
  importing: boolean;
  downloadingExcel: boolean;
  onImport: (file: File) => void;
  onDownloadExcel: () => void;
  onClose: () => void;
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const elegir = (f?: File) => {
    if (!f) return;
    const problema = validarArchivo(f);
    setError(problema);
    setFile(problema ? null : f);
  };

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    elegir(e.target.files?.[0]);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    elegir(e.dataTransfer.files?.[0]);
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title="Cargar inventario"
      subtitle="Sube un archivo CSV con tus productos y servicios. Entran «En revisión» y se publican cuando el administrador los aprueba."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => file && onImport(file)} disabled={!file || importing}>
            <Upload className="h-4 w-4" /> {importing ? 'Cargando…' : 'Cargar inventario'}
          </Button>
        </>
      )}
    >
      <div className="space-y-4 pb-3">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${dragging ? 'border-[#4F6F52] bg-[#DCE8D2]/60' : 'border-[#2F3A2F]/15 bg-white'}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={onChange}
            className="sr-only"
            aria-label="Archivo de inventario"
          />
          {file ? (
            <div className="flex items-center justify-center gap-3 text-left">
              {file.name.toLowerCase().endsWith('.csv')
                ? <FileText className="h-8 w-8 shrink-0 text-[#4F6F52]" />
                : <FileSpreadsheet className="h-8 w-8 shrink-0 text-[#4F6F52]" />}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#2F3A2F]">{file.name}</p>
                <p className="text-xs text-[#2F3A2F]/60">{tamano(file.size)}</p>
              </div>
              <button type="button" onClick={() => setFile(null)} aria-label="Quitar archivo" className="rounded-full p-1 text-[#2F3A2F]/50 hover:bg-black/5">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              <Upload className="mx-auto h-8 w-8 text-[#86A789]" />
              <p className="mt-2 text-sm font-semibold text-[#2F3A2F]">Arrastra tu archivo aquí</p>
              <p className="text-xs text-[#2F3A2F]/60">o</p>
            </>
          )}
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => inputRef.current?.click()}>
            {file ? 'Elegir otro archivo' : 'Seleccionar archivo'}
          </Button>
          {error && <p role="alert" className="mt-2 text-xs font-semibold text-[#B4533C]">{error}</p>}
        </div>

        <section className="rounded-2xl bg-white p-4 ring-1 ring-[#2F3A2F]/10" aria-labelledby="formato-csv">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 id="formato-csv" className="text-sm font-extrabold text-[#2F3A2F]">Formato aceptado: CSV</h3>
              <p className="mt-0.5 text-xs leading-relaxed text-[#2F3A2F]/65">
                Archivo <b>.csv</b> en UTF-8, separado por comas (<code>,</code>) o punto y coma (<code>;</code>), máx. 2 MB.
                La primera fila son los encabezados, en minúsculas y en cualquier orden; cada fila siguiente es un producto o servicio.
                Si una fila tiene errores no se carga nada, para que corrijas y vuelvas a subir el archivo completo.
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={descargarPlantillaCsv}>
              <Download className="h-4 w-4" /> Plantilla CSV
            </Button>
          </div>

          <div className="mt-3 max-h-56 overflow-auto rounded-xl ring-1 ring-[#2F3A2F]/10">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#DCE8D2] text-[#2F3A2F]">
                <tr>
                  <th className="px-3 py-2 font-bold">Columna</th>
                  <th className="px-3 py-2 font-bold">Obligatoria</th>
                  <th className="px-3 py-2 font-bold">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2F3A2F]/5 text-[#2F3A2F]/80">
                {COLUMNAS.map((c) => (
                  <tr key={c.nombre}>
                    <td className="px-3 py-1.5 font-mono text-[11px] font-semibold text-[#3E5C41]">{c.nombre}</td>
                    <td className="px-3 py-1.5">{c.requerida}</td>
                    <td className="px-3 py-1.5">{c.ejemplo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-[11px] text-[#2F3A2F]/55">Ejemplo:</p>
          <pre className="mt-1 overflow-x-auto rounded-xl bg-[#F7F3E8] p-3 text-[11px] leading-relaxed text-[#2F3A2F]/80">
{`tipo,nombre,descripcion,precio,tarifa_iva,stock,unidad_medida
NO_PERECIBLE,Café molido 500 g,Tueste medio de Loja,8.50,15,35,funda`}
          </pre>
        </section>

        <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#2F3A2F]/60">
          ¿Prefieres Excel? También se acepta un .xlsx con la plantilla de Excel (una hoja por tipo).
          <button type="button" onClick={onDownloadExcel} disabled={downloadingExcel} className="font-semibold text-[#4F6F52] underline disabled:opacity-50">
            {downloadingExcel ? 'Descargando…' : 'Descargar plantilla Excel'}
          </button>
        </p>
      </div>
    </Modal>
  );
};
