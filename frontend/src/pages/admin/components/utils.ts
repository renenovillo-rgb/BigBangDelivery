/* ------------------------------------------------------------------ */
/*  Utilidades autocontenidas del panel de administración (/admin)     */
/*  Paleta Organic Modern / Eco-Editorial:                             */
/*  fondo #F7F5EC · tarjetas #FFFFFF · primario #4A6B4E · acento #D9E7D6 */
/* ------------------------------------------------------------------ */

export const money = (value: number): string => {
  const safe = Number.isFinite(value) ? value : 0;
  return `$${safe.toFixed(2)}`;
};

export const round2 = (value: number): number => Math.round(value * 100) / 100;

export const normalizeEstado = (value?: string | null): string =>
  (value ?? '').trim().toLowerCase();

export const inputCls =
  'w-full min-w-0 bg-transparent text-[15px] text-[#2F3A2F] outline-none placeholder:text-[#2F3A2F]/35';

/* ------------------------------- Fechas ------------------------------- */

const pad = (n: number): string => String(n).padStart(2, '0');

export const dateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const extractDateKey = (value?: string | null): string => {
  if (!value) return '';
  const isoMatch = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : dateKey(parsed);
};

export const daysFromNow = (days: number, hour = 10, minute = 0): Date => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d;
};

/** Días que faltan hasta una fecha ISO o 'YYYY-MM-DD' (negativo si ya venció). */
export const daysUntil = (value?: string | null): number | null => {
  const key = extractDateKey(value);
  if (!key) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${key}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export const weekdayShort = (key: string): string => {
  const parsed = new Date(`${key}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? '' : WEEKDAYS[parsed.getDay()];
};

/** Formatea ISO ('2026-11-21T09:40:00Z') o '2026-11-21 09:40' → '21 nov · 09:40' */
export const prettyStamp = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    const day = parsed.getDate();
    const month = MONTHS[parsed.getMonth()];
    const hasTime = value.includes('T') || value.includes(':');
    if (hasTime) {
      return `${day} ${month} · ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
    }
    return `${day} ${month} ${parsed.getFullYear()}`;
  }
  const [datePart, timePart = ''] = value.split(' ');
  const parts = datePart.split('-');
  if (parts.length === 3) {
    const monthIndex = Number(parts[1]) - 1;
    const dayNum = Number(parts[2]);
    if (monthIndex >= 0 && monthIndex < 12 && Number.isFinite(dayNum)) {
      return `${dayNum} ${MONTHS[monthIndex]}${timePart ? ` · ${timePart.slice(0, 5)}` : ''}`;
    }
  }
  return value;
};

/* ---------------------------- Tonos visuales ---------------------------- */

export const TONES = {
  green: 'bg-[#D9E7D6] text-[#355238]',
  amber: 'bg-[#F8EBC2] text-[#8A6D12]',
  blue: 'bg-[#DCE8F2] text-[#3A6490]',
  teal: 'bg-[#D3EAE4] text-[#2F6B5E]',
  red: 'bg-[#F2D9D0] text-[#9A3F2A]',
  gray: 'bg-[#2F3A2F]/10 text-[#2F3A2F]/70',
} as const;

export type Tone = keyof typeof TONES;

export const extractErrorMessage = (error: unknown, fallback = 'Ocurrió un error inesperado'): string => {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
};

/** Valida que una URL sea http(s) segura y bloquea esquemas javascript:/data:. */
export const safeHttpUrl = (value?: string | null): string | null => {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
};

/**
 * Frase que explica el efecto en el catálogo de suspender o reactivar una tienda o categoría.
 * Devuelve '' si no hay productos publicados afectados.
 */
export const avisoCatalogo = (productosPublicados: number | undefined, visibles: boolean): string => {
  if (!productosPublicados) return '';
  const n = productosPublicados;
  const sujeto = n === 1 ? 'Su producto publicado' : `Sus ${n} productos publicados`;
  const verbo = visibles
    ? n === 1 ? 'vuelve a mostrarse' : 'vuelven a mostrarse'
    : n === 1 ? 'deja de mostrarse' : 'dejan de mostrarse';
  return ` ${sujeto} ${verbo} en el catálogo.`;
};
