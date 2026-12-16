import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode, TouchEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  MapPin,
  Star,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Seller, Service } from './catalog';
import { money, ratingLabel } from './buyerFormat';

export const BuyerContainer = ({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) => <div className={`mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 ${className}`}>{children}</div>;

export const PrimaryButton = ({
  children,
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type={type}
    className={`flex w-full items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-5 py-3.5 text-sm font-bold text-[#F7F3E8] shadow-md shadow-[#4F6F52]/20 transition hover:bg-[#435E46] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:text-base ${className}`}
    {...props}
  >
    {children}
  </button>
);

export const BuyerField = ({
  label,
  icon: Icon,
  error,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  error?: string;
  children: ReactNode;
}) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">
      {label}
    </span>
    <div
      className={`flex items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 transition focus-within:ring-2 ${
        error
          ? 'ring-[#B4533C] focus-within:ring-[#B4533C]'
          : 'ring-[#2F3A2F]/10 focus-within:ring-[#4F6F52]'
      }`}
    >
      {Icon && <Icon className="h-5 w-5 shrink-0 text-[#86A789]" />}
      {children}
    </div>
    {error && <span className="mt-1 block px-1 text-xs font-medium text-[#9A3F2A]">{error}</span>}
  </label>
);

export const BuyerBadge = ({
  children,
  icon: Icon,
}: {
  children: ReactNode;
  icon?: LucideIcon;
}) => (
  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#4F6F52] px-3 py-1.5 text-[11px] font-semibold text-[#F7F3E8] shadow sm:text-xs">
    {Icon && <Icon className="h-3.5 w-3.5" />}
    {children}
  </span>
);

export const SummaryRow = ({
  label,
  value,
  strong,
  green,
}: {
  label: string;
  value: string;
  strong?: boolean;
  green?: boolean;
}) => (
  <div
    className={`flex items-center justify-between gap-3 ${
      strong ? 'text-base font-extrabold text-[#2F3A2F]' : 'text-sm text-[#2F3A2F]/70'
    }`}
  >
    <span>{label}</span>
    <span className={green ? 'font-semibold text-[#4F6F52]' : ''}>{value}</span>
  </div>
);

export const LettuceIllustration = () => (
  <svg viewBox="0 0 240 240" className="h-full w-full" role="img" aria-label="Lechuga fresca">
    <defs>
      <radialGradient id="lg1" cx="50%" cy="45%" r="60%">
        <stop offset="0%" stopColor="#CFE3B4" />
        <stop offset="100%" stopColor="#7FA56F" />
      </radialGradient>
      <radialGradient id="lg2" cx="50%" cy="50%" r="60%">
        <stop offset="0%" stopColor="#E3EFC9" />
        <stop offset="100%" stopColor="#9DBF86" />
      </radialGradient>
    </defs>
    <ellipse cx="120" cy="214" rx="68" ry="9" fill="#2F3A2F" opacity="0.12" />
    <g>
      <ellipse cx="68" cy="132" rx="40" ry="62" fill="#6F9561" transform="rotate(-28 68 132)" />
      <ellipse cx="172" cy="132" rx="40" ry="62" fill="#6F9561" transform="rotate(28 172 132)" />
      <ellipse cx="90" cy="118" rx="44" ry="76" fill="url(#lg1)" transform="rotate(-14 90 118)" />
      <ellipse cx="150" cy="118" rx="44" ry="76" fill="url(#lg1)" transform="rotate(14 150 118)" />
      <ellipse cx="120" cy="110" rx="46" ry="82" fill="url(#lg2)" />
      <ellipse cx="120" cy="96" rx="26" ry="50" fill="#EAF3D2" opacity="0.85" />
      <path
        d="M120 40 V180 M120 90 L96 66 M120 112 L148 82 M120 140 L94 116"
        stroke="#7FA56F"
        strokeWidth="2.5"
        strokeLinecap="round"
        fill="none"
        opacity="0.55"
      />
    </g>
    <path d="M104 196 Q120 214 136 196 L132 208 Q120 218 108 208Z" fill="#B58B5C" />
  </svg>
);

const GreenhouseScene = () => (
  <svg
    viewBox="0 0 400 160"
    preserveAspectRatio="xMidYMid slice"
    className="h-full w-full"
    role="img"
    aria-label="Invernadero hidropónico"
  >
    <defs>
      <linearGradient id="gh-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#CFE6F2" />
        <stop offset="100%" stopColor="#F4F1DC" />
      </linearGradient>
      <linearGradient id="gh-glass" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.8" />
        <stop offset="100%" stopColor="#D6E8DA" stopOpacity="0.6" />
      </linearGradient>
      <clipPath id="gh-clip">
        <path d="M100 132 V88 Q100 28 200 28 Q300 28 300 88 V132Z" />
      </clipPath>
    </defs>
    <rect width="400" height="160" fill="url(#gh-sky)" />
    <circle cx="335" cy="30" r="16" fill="#F6D58A" />
    <path d="M0 105 Q100 75 200 98 T400 88 V160 H0Z" fill="#B5D0A5" />
    <path d="M0 128 Q120 104 250 124 T400 116 V160 H0Z" fill="#86A789" />
    <path d="M100 132 V88 Q100 28 200 28 Q300 28 300 88 V132Z" fill="url(#gh-glass)" />
    <g clipPath="url(#gh-clip)" stroke="#6B8F73" strokeWidth="1.5" opacity="0.8">
      {[130, 165, 200, 235, 270].map((x) => (
        <line key={x} x1={x} y1="20" x2={x} y2="132" />
      ))}
      <line x1="95" y1="88" x2="305" y2="88" />
    </g>
    <path
      d="M100 132 V88 Q100 28 200 28 Q300 28 300 88 V132Z"
      fill="none"
      stroke="#6B8F73"
      strokeWidth="3"
    />
    {[0, 1, 2, 3, 4, 5, 6].map((i) => (
      <ellipse key={`a${i}`} cx={118 + i * 28} cy="118" rx="11" ry="7" fill="#6F9561" />
    ))}
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <ellipse key={`b${i}`} cx={132 + i * 28} cy="127" rx="11" ry="7" fill="#8FB57B" />
    ))}
    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => (
      <ellipse key={`c${i}`} cx={20 + i * 30} cy="148" rx="12" ry="7" fill="#5E8452" />
    ))}
  </svg>
);

const FieldScene = () => (
  <svg
    viewBox="0 0 400 160"
    preserveAspectRatio="xMidYMid slice"
    className="h-full w-full"
    role="img"
    aria-label="Campo de cultivo"
  >
    <defs>
      <linearGradient id="fd-sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#DDEBF2" />
        <stop offset="100%" stopColor="#F6F0D8" />
      </linearGradient>
    </defs>
    <rect width="400" height="160" fill="url(#fd-sky)" />
    <circle cx="70" cy="32" r="16" fill="#F6D58A" />
    <ellipse cx="190" cy="34" rx="30" ry="9" fill="#FFFFFF" opacity="0.8" />
    <ellipse cx="215" cy="29" rx="20" ry="8" fill="#FFFFFF" opacity="0.8" />
    <path d="M0 90 Q120 55 250 85 T400 70 V160 H0Z" fill="#C5D8A8" />
    <path d="M0 110 Q200 90 400 108 V160 H0Z" fill="#9DBA7E" />
    {[118, 128, 138, 148, 158].map((y) => (
      <path
        key={y}
        d={`M0 ${y} Q200 ${y - 18} 400 ${y - 2}`}
        fill="none"
        stroke="#6F9561"
        strokeWidth="3"
      />
    ))}
    <rect x="300" y="72" width="44" height="30" fill="#C9895B" />
    <polygon points="296,72 322,52 348,72" fill="#8C4A2F" />
    <rect x="314" y="84" width="16" height="18" fill="#7A3E26" />
  </svg>
);

const CoverArt = ({
  seller,
  tone,
  iconColor,
  Icon,
}: {
  seller: Seller;
  tone: string;
  iconColor: string;
  Icon: LucideIcon;
}) => {
  if (seller.photo) {
    return <img src={seller.photo} alt={`Foto de ${seller.name}`} className="h-full w-full object-cover" />;
  }
  if (seller.cover === 'invernadero') return <GreenhouseScene />;
  if (seller.cover === 'campo') return <FieldScene />;
  return (
    <div className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${tone}`}>
      <Icon className={`h-20 w-20 opacity-40 ${iconColor}`} strokeWidth={1.2} />
    </div>
  );
};

export const SellerProfile = ({
  seller,
  tone,
  iconColor,
  Icon,
  countLabel,
}: {
  seller: Seller;
  tone: string;
  iconColor: string;
  Icon: LucideIcon;
  countLabel: string;
}) => (
  <div className="min-h-full bg-[#FFFFFF] pb-24">
    <div className="h-36 sm:h-44">
      <CoverArt seller={seller} tone={tone} iconColor={iconColor} Icon={Icon} />
    </div>

    <div className="px-5 sm:px-6">
      <span
        className={`-mt-8 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br shadow-md ring-4 ring-white ${tone}`}
      >
        <Icon className={`h-8 w-8 ${iconColor}`} strokeWidth={1.5} />
      </span>

      <h3 className="mt-3 text-lg font-extrabold leading-tight text-[#2F3A2F] sm:text-xl">
        {seller.name}
      </h3>
      <p className="text-sm font-medium text-[#4F6F52]">{seller.tagline}</p>
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#2F3A2F]/60">
        <MapPin className="h-3.5 w-3.5 text-[#86A789]" /> {seller.location}
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
        <div className="rounded-2xl bg-[#F7F3E8] px-2 py-3">
          <div className="flex items-center justify-center gap-1 text-lg font-extrabold text-[#2F3A2F]">
            <Star className="h-4 w-4 fill-[#D9A441] text-[#D9A441]" /> {ratingLabel(seller.rating)}
          </div>
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#6B7A6B]">
            Puntuación
          </div>
        </div>
        <div className="rounded-2xl bg-[#F7F3E8] px-2 py-3">
          <div className="text-lg font-extrabold text-[#2F3A2F]">{seller.reviews}</div>
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#6B7A6B]">
            {countLabel}
          </div>
        </div>
        <div className="rounded-2xl bg-[#F7F3E8] px-2 py-3">
          <div className="text-lg font-extrabold text-[#2F3A2F]">{seller.since}</div>
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#6B7A6B]">
            En BigBan desde
          </div>
        </div>
      </div>

      <p className="mt-4 text-[13px] leading-relaxed text-[#2F3A2F]/75 sm:text-sm">
        {seller.about}
      </p>

      <h4 className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
        A qué se dedican
      </h4>
      <div className="flex flex-wrap gap-2">
        {seller.activities.map((a) => (
          <span
            key={a}
            className="rounded-full bg-[#DCE8D2] px-2.5 py-1 text-[11px] font-semibold text-[#3E5C41]"
          >
            {a}
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5">
        {seller.badges.map((b) => (
          <span key={b} className="flex items-center gap-1.5 text-xs font-semibold text-[#4F6F52]">
            <BadgeCheck className="h-4 w-4" /> {b}
          </span>
        ))}
      </div>
    </div>
  </div>
);

export const MediaPager = ({
  main,
  profile,
  legend,
  backLabel,
}: {
  main: ReactNode;
  profile: ReactNode;
  legend: string;
  backLabel: string;
}) => {
  const [page, setPage] = useState(0);
  const touchX = useRef<number | null>(null);

  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (dx < -50) setPage(1);
    else if (dx > 50) setPage(0);
  };

  return (
    <div
      role="region"
      aria-roledescription="carrusel"
      aria-label="Imagen y perfil del vendedor"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') setPage(1);
        if (e.key === 'ArrowLeft') setPage(0);
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches[0].clientX;
      }}
      onTouchEnd={onTouchEnd}
      className="relative h-[26rem] overflow-hidden rounded-3xl bg-[#FFFFFF] shadow-sm ring-1 ring-black/5 sm:h-[30rem] lg:h-[34rem]"
    >
      <div
        className="flex h-full transition-transform duration-500 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(-${page * 100}%)` }}
      >
        <div className="h-full w-full shrink-0" inert={page !== 0} aria-hidden={page !== 0}>
          {main}
        </div>
        <div
          className="h-full w-full shrink-0 overflow-y-auto"
          inert={page !== 1}
          aria-hidden={page !== 1}
        >
          {profile}
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 flex items-center justify-between gap-3">
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-2.5 shadow-sm backdrop-blur">
          {[`Ver ${backLabel.replace('Volver al ', '')}`, legend].map((label, i) => (
            <button
              type="button"
              key={label}
              onClick={() => setPage(i)}
              aria-label={label}
              aria-current={page === i}
              className={`h-2.5 rounded-full transition-all ${
                page === i ? 'w-6 bg-[#4F6F52]' : 'w-2.5 bg-[#2F3A2F]/25 hover:bg-[#2F3A2F]/40'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => setPage((p) => (p === 0 ? 1 : 0))}
          className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-full bg-[#2F3A2F] px-4 py-2.5 text-[13px] font-semibold text-[#F7F3E8] shadow-lg transition hover:bg-[#1F2820] active:scale-95 sm:text-sm"
        >
          {page === 0 ? (
            <>
              <span className="truncate">{legend}</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </>
          ) : (
            <>
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="truncate">{backLabel}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

export const ServiceRequestModal = ({
  service,
  onClose,
}: {
  service: Service;
  onClose: () => void;
}) => {
  const [when, setWhen] = useState('Hoy');
  const [notes, setNotes] = useState('');
  const [sent, setSent] = useState(false);
  const Icon = service.icon;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Solicitar ${service.title}`}
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[#2F3A2F]/55 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] bg-[#F7F3E8] p-5 shadow-2xl sm:rounded-[2rem] sm:p-8"
      >
        {sent ? (
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#4F6F52]">
              <CheckCircle2 className="h-9 w-9 text-[#F7F3E8]" />
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-[#2F3A2F]">Solicitud enviada</h2>
            <p className="mt-2 text-sm text-[#2F3A2F]/65">
              {service.provider} se pondrá en contacto contigo para confirmar el horario y el precio
              final.
            </p>
            <PrimaryButton className="mt-6" onClick={onClose}>
              Listo
            </PrimaryButton>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-4">
              <div
                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${service.tone}`}
              >
                <Icon className={`h-8 w-8 ${service.iconColor}`} strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold leading-snug text-[#2F3A2F]">
                  {service.title}
                </h2>
                <p className="text-sm font-medium text-[#4F6F52]">{service.provider}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-[#2F3A2F]/60">
                  <BadgeCheck className="h-4 w-4 text-[#4F6F52]" /> Aprobado por la administración
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#2F3A2F]/70">{service.description}</p>
            <div className="mt-3 flex items-center justify-between rounded-2xl bg-[#FFFFFF] px-4 py-3 text-sm ring-1 ring-black/5">
              <span className="text-[#2F3A2F]/60">Tarifa referencial</span>
              <span className="font-extrabold text-[#4F6F52]">
                {money(service.price)} / {service.unit}
              </span>
            </div>

            <h3 className="mb-2.5 mt-5 text-sm font-bold text-[#2F3A2F]">¿Cuándo lo necesitas?</h3>
            <div className="grid grid-cols-3 gap-2.5">
              {['Hoy', 'Mañana', 'Esta semana'].map((w) => (
                <button
                  type="button"
                  key={w}
                  onClick={() => setWhen(w)}
                  aria-pressed={when === w}
                  className={`rounded-2xl px-3 py-2.5 text-sm font-semibold transition ${
                    when === w
                      ? 'bg-[#4F6F52] text-[#F7F3E8] shadow-md'
                      : 'bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/10 hover:ring-[#4F6F52]/50'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>

            <h3 className="mb-2.5 mt-5 text-sm font-bold text-[#2F3A2F]">
              Detalles de la solicitud
            </h3>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Cuéntanos qué necesitas y dónde (referencia de la dirección)…"
              className="w-full resize-none rounded-2xl bg-[#FFFFFF] p-4 text-sm text-[#2F3A2F] outline-none ring-1 ring-black/10 placeholder:text-[#2F3A2F]/35 focus:ring-2 focus:ring-[#4F6F52]"
            />

            <PrimaryButton className="mt-5" onClick={() => setSent(true)}>
              Enviar solicitud <ArrowRight className="h-5 w-5" />
            </PrimaryButton>
          </>
        )}
      </div>
    </div>
  );
};
