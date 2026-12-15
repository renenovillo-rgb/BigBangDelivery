import { useEffect, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Leaf, Loader2, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { TONES, inputCls } from './utils';
import type { Tone } from './utils';

/* ------------------------------------------------------------------ */
/*  Primitivos UI autocontenidos del panel de administración (/admin)  */
/*  Estilo Organic Modern / Eco-Editorial                              */
/*  Fondo #F7F5EC · Tarjetas #FFFFFF · Primario #4A6B4E · Acento #D9E7D6 */
/* ------------------------------------------------------------------ */

export const Container = ({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={`mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 ${className}`}>{children}</div>
);

export const BrandInline = ({
  onDark = false,
  subtitle = 'Administración',
}: {
  onDark?: boolean;
  subtitle?: string;
}) => (
  <div className="flex items-center gap-2.5">
    <span
      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
        onDark ? 'bg-[#F7F5EC]/15 text-[#D9E7D6]' : 'bg-[#D9E7D6] text-[#4A6B4E]'
      }`}
    >
      <Leaf className="h-5 w-5" />
    </span>
    <span className="leading-none">
      <span
        className={`block text-xl font-black lowercase tracking-tight ${
          onDark ? 'text-[#F7F5EC]' : 'text-[#2F3A2F]'
        }`}
      >
        big<span className={onDark ? 'text-[#D9E7D6]' : 'text-[#4A6B4E]'}>ban</span>
      </span>
      <span
        className={`hidden text-[9px] font-semibold uppercase tracking-[0.2em] sm:block ${
          onDark ? 'text-[#D9E7D6]' : 'text-[#6B7A6B]'
        }`}
      >
        {subtitle}
      </span>
    </span>
  </div>
);

export const Card = ({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) => (
  <div className={`rounded-3xl bg-[#FFFFFF] ring-1 ring-black/5 ${className}`}>{children}</div>
);

export const PageHeading = ({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) => (
  <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h1 className="text-2xl font-extrabold text-[#2F3A2F] sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-[#2F3A2F]/60">{subtitle}</p>}
    </div>
    {action}
  </div>
);

export const SectionTitle = ({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) => (
  <div className="mb-3 flex items-center justify-between gap-3">
    <h2 className="text-base font-extrabold text-[#2F3A2F] sm:text-lg">{children}</h2>
    {action}
  </div>
);

/* ------------------------------- Botones ------------------------------- */

const BUTTON_VARIANTS = {
  primary: 'bg-[#4A6B4E] text-[#F7F5EC] shadow-md shadow-[#4A6B4E]/20 hover:bg-[#3B573E]',
  secondary: 'bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-[#2F3A2F]/15 hover:bg-[#D9E7D6]/60',
  danger: 'bg-[#F2D9D0] text-[#9A3F2A] hover:bg-[#EBC6B9]',
  ghost: 'text-[#4A6B4E] hover:bg-[#D9E7D6]/60',
} as const;

type ButtonVariant = keyof typeof BUTTON_VARIANTS;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
};

const buttonCls = (variant: ButtonVariant, size: 'sm' | 'md', className: string) =>
  `inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
    size === 'sm' ? 'px-3.5 py-2 text-[13px]' : 'px-5 py-3 text-sm'
  } ${BUTTON_VARIANTS[variant]} ${className}`;

export const Button = ({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) => (
  <button type={type} className={buttonCls(variant, size, className)} {...props} />
);

export const LinkButton = ({
  to,
  variant = 'secondary',
  size = 'sm',
  className = '',
  children,
}: {
  to: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  className?: string;
  children: ReactNode;
}) => (
  <Link to={to} className={buttonCls(variant, size, className)}>
    {children}
  </Link>
);

/* ------------------------------ Formularios ------------------------------ */

export const Field = ({
  label,
  icon: Icon,
  hint,
  error,
  children,
  className = '',
}: {
  label: string;
  icon?: LucideIcon;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) => (
  <label className={`block ${className}`}>
    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">
      {label}
    </span>
    <div
      className={`flex items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 transition focus-within:ring-2 ${
        error
          ? 'ring-[#B4533C] focus-within:ring-[#B4533C]'
          : 'ring-[#2F3A2F]/10 focus-within:ring-[#4A6B4E]'
      }`}
    >
      {Icon && <Icon className="h-5 w-5 shrink-0 text-[#7C9A7F]" />}
      {children}
    </div>
    {error ? (
      <span className="mt-1.5 block px-1 text-xs font-medium text-[#B4533C]">{error}</span>
    ) : hint ? (
      <span className="mt-1.5 block px-1 text-xs text-[#2F3A2F]/50">{hint}</span>
    ) : null}
  </label>
);

export const Switch = ({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
      checked ? 'bg-[#4A6B4E]' : 'bg-[#2F3A2F]/20'
    }`}
  >
    <span
      className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
        checked ? 'left-[1.375rem]' : 'left-0.5'
      }`}
    />
  </button>
);

/* --------------------------- Etiquetas y filtros --------------------------- */

export const Pill = ({
  tone,
  children,
  icon: Icon,
  className = '',
}: {
  tone: Tone;
  children: ReactNode;
  icon?: LucideIcon;
  className?: string;
}) => (
  <span
    className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${TONES[tone]} ${className}`}
  >
    {Icon && <Icon className="h-3.5 w-3.5" />}
    {children}
  </span>
);

export const Chip = ({
  active,
  onClick,
  children,
  count,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  count?: number;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
      active
        ? 'bg-[#2F3A2F] text-[#F7F5EC]'
        : 'bg-[#FFFFFF] text-[#2F3A2F]/75 ring-1 ring-black/5 hover:bg-[#D9E7D6]/60'
    }`}
  >
    {children}
    {count !== undefined && (
      <span
        className={`rounded-full px-1.5 text-[11px] font-bold ${
          active ? 'bg-white/20' : 'bg-[#2F3A2F]/10'
        }`}
      >
        {count}
      </span>
    )}
  </button>
);

export const StatCard = ({
  icon: Icon,
  label,
  value,
  hint,
  accent = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  accent?: boolean;
}) => (
  <div
    className={`rounded-3xl p-4 sm:p-5 ${
      accent ? 'bg-[#4A6B4E] text-[#F7F5EC]' : 'bg-[#FFFFFF] ring-1 ring-black/5'
    }`}
  >
    <span
      className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
        accent ? 'bg-white/20' : 'bg-[#D9E7D6] text-[#4A6B4E]'
      }`}
    >
      <Icon className="h-5 w-5" />
    </span>
    <p
      className={`mt-3 text-xs font-semibold uppercase tracking-wide ${
        accent ? 'text-[#D9E7D6]' : 'text-[#6B7A6B]'
      }`}
    >
      {label}
    </p>
    <p className={`mt-0.5 text-2xl font-extrabold sm:text-3xl ${accent ? '' : 'text-[#2F3A2F]'}`}>
      {value}
    </p>
    {hint && (
      <p className={`mt-1 text-xs ${accent ? 'text-[#D9E7D6]' : 'text-[#2F3A2F]/55'}`}>{hint}</p>
    )}
  </div>
);

export const EmptyState = ({
  icon: Icon = Leaf,
  title,
  text,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  text?: string;
  action?: ReactNode;
}) => (
  <div className="flex flex-col items-center rounded-3xl bg-[#FFFFFF] p-8 text-center ring-1 ring-black/5 sm:p-12">
    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#D9E7D6] text-[#4A6B4E]">
      <Icon className="h-7 w-7" />
    </span>
    <p className="mt-4 text-base font-extrabold text-[#2F3A2F]">{title}</p>
    {text && <p className="mt-1 max-w-sm text-sm text-[#2F3A2F]/55">{text}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const LoadingState = ({ label = 'Cargando información…' }: { label?: string }) => (
  <div className="flex flex-col items-center justify-center gap-3 rounded-3xl bg-[#FFFFFF] p-12 text-center ring-1 ring-black/5">
    <Loader2 className="h-7 w-7 animate-spin text-[#4A6B4E]" />
    <p className="text-sm font-medium text-[#2F3A2F]/60">{label}</p>
  </div>
);

export const FeedbackBanner = ({
  type,
  message,
  onDismiss,
}: {
  type: 'error' | 'success';
  message: string;
  onDismiss?: () => void;
}) => (
  <div
    role={type === 'error' ? 'alert' : 'status'}
    className={`flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-medium ${
      type === 'error'
        ? 'bg-[#F2D9D0] text-[#7A3322]'
        : 'bg-[#D9E7D6] text-[#355238]'
    }`}
  >
    {type === 'error' ? (
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
    ) : (
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
    )}
    <span className="flex-1">{message}</span>
    {onDismiss && (
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Descartar aviso"
        className="rounded-full p-0.5 opacity-70 transition hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    )}
  </div>
);

/* --------------------------------- Modal --------------------------------- */

export const Modal = ({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
  locked = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  locked?: boolean;
}) => {
  useEffect(() => {
    if (locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!locked) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#2F3A2F]/55 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-[2rem] bg-[#F7F5EC] shadow-2xl sm:rounded-[2rem] ${
          wide ? 'max-w-2xl' : 'max-w-lg'
        }`}
      >
        <div className="flex items-start gap-4 px-5 pb-2 pt-5 sm:px-8 sm:pt-7">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold leading-snug text-[#2F3A2F] sm:text-xl">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-sm text-[#2F3A2F]/60">{subtitle}</p>}
          </div>
          <button
            type="button"
            disabled={locked}
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/5 transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-3 sm:px-8">{children}</div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-3 border-t border-[#2F3A2F]/10 px-5 py-4 sm:px-8">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * Confirmación de una acción. Con `reason`, pide además un motivo (obligatorio salvo
 * `reason.optional`) y lo pasa a `onConfirm`; queda guardado en la bitácora del backend.
 */
export const ConfirmModal = ({
  title,
  text,
  confirmLabel,
  busy = false,
  reason,
  onConfirm,
  onClose,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  busy?: boolean;
  reason?: { placeholder: string; optional?: boolean };
  onConfirm: (reason?: string) => void | Promise<void>;
  onClose: () => void;
}) => {
  const [value, setValue] = useState('');
  const [missing, setMissing] = useState(false);

  const confirm = () => {
    if (!reason) {
      void onConfirm();
      return;
    }
    const trimmed = value.trim();
    if (!reason.optional && !trimmed) {
      setMissing(true);
      return;
    }
    void onConfirm(trimmed || undefined);
  };

  return (
    <Modal
      title={title}
      locked={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={busy} onClick={confirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="pb-2 text-sm leading-relaxed text-[#2F3A2F]/70">{text}</p>
      {reason && (
        <div className="pb-3 pt-2">
          <Field
            label={reason.optional ? 'Motivo (opcional)' : 'Motivo'}
            error={missing ? 'Indica un motivo para continuar.' : undefined}
          >
            <textarea
              rows={3}
              maxLength={500}
              value={value}
              disabled={busy}
              onChange={(e) => {
                setValue(e.target.value);
                setMissing(false);
              }}
              placeholder={reason.placeholder}
              className={`${inputCls} resize-none`}
            />
          </Field>
        </div>
      )}
    </Modal>
  );
};
