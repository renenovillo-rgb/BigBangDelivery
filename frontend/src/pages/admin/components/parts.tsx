import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, X } from 'lucide-react';
import type { SolicitudHistoriaProducto } from '../../../types';
import { getStoryStatus, isPendingStory } from './labels';
import { Button, Card, Field, Modal, Pill } from './ui';
import { inputCls, prettyStamp, safeHttpUrl } from './utils';

/* ------------------------------------------------------------------ */
/*  Piezas reutilizables del panel de administración (/admin)          */
/* ------------------------------------------------------------------ */

export const Avatar = ({
  name,
  className = 'h-11 w-11 text-base',
}: {
  name: string;
  className?: string;
}) => {
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-[#4A6B4E] font-bold text-[#F7F5EC] ${className}`}
    >
      {initial}
    </span>
  );
};

export const StoreLink = ({ id, name }: { id: string; name: string }) => (
  <Link
    to={`/admin/stores/${id}`}
    className="inline-flex items-center gap-0.5 font-bold text-[#2F3A2F] hover:text-[#4A6B4E] hover:underline"
  >
    {name} <ChevronRight className="h-3.5 w-3.5" />
  </Link>
);

/** Botones Aprobar / Rechazar con modal de confirmación y motivo (cerrable con Escape). */
export const ReviewActions = ({
  onApprove,
  onReject,
  approveLabel = 'Aprobar',
  rejectLabel = 'Rechazar',
  approveTitle,
  approveSubtitle = 'Esta acción actualizará el estado de inmediato.',
  reasonTitle,
  reasonSubtitle = 'El vendedor podrá ver estas observaciones.',
  reasonHint,
  requireReason = true,
  busy = false,
}: {
  onApprove: () => void | Promise<void>;
  onReject: (reason: string) => void | Promise<void>;
  approveLabel?: string;
  rejectLabel?: string;
  approveTitle?: string;
  approveSubtitle?: string;
  reasonTitle: string;
  reasonSubtitle?: string;
  reasonHint: string;
  requireReason?: boolean;
  busy?: boolean;
}) => {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(false);

  const closeReject = () => {
    setRejectOpen(false);
    setReason('');
    setError(false);
  };

  const confirmReject = async () => {
    const trimmed = reason.trim();
    if (requireReason && !trimmed) {
      setError(true);
      return;
    }
    await onReject(trimmed);
    closeReject();
  };

  const confirmApprove = async () => {
    await onApprove();
    setApproveOpen(false);
  };

  return (
    <>
      <Button variant="danger" size="sm" disabled={busy} onClick={() => setRejectOpen(true)}>
        <X className="h-4 w-4" /> {rejectLabel}
      </Button>
      <Button
        size="sm"
        disabled={busy}
        onClick={() => {
          if (approveTitle) {
            setApproveOpen(true);
          } else {
            void onApprove();
          }
        }}
      >
        <Check className="h-4 w-4" /> {approveLabel}
      </Button>

      {approveOpen && approveTitle && (
        <Modal
          locked={busy}
          onClose={() => setApproveOpen(false)}
          title={approveTitle}
          subtitle={approveSubtitle}
          footer={
            <>
              <Button variant="secondary" disabled={busy} onClick={() => setApproveOpen(false)}>
                Cancelar
              </Button>
              <Button disabled={busy} onClick={() => void confirmApprove()}>
                <Check className="h-4 w-4" /> {approveLabel}
              </Button>
            </>
          }
        >
          <p className="pb-2 text-sm leading-relaxed text-[#2F3A2F]/70">
            Confirma que revisaste la información antes de aprobarla.
          </p>
        </Modal>
      )}

      {rejectOpen && (
        <Modal
          locked={busy}
          onClose={closeReject}
          title={reasonTitle}
          subtitle={reasonSubtitle}
          footer={
            <>
              <Button variant="secondary" disabled={busy} onClick={closeReject}>
                Volver
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void confirmReject()}>
                {rejectLabel}
              </Button>
            </>
          }
        >
          <div className="pb-3">
            <Field
              label={requireReason ? 'Motivo' : 'Motivo (opcional)'}
              error={error ? 'Indica un motivo para continuar.' : undefined}
            >
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(false);
                }}
                placeholder={reasonHint}
                className={`${inputCls} resize-none`}
              />
            </Field>
          </div>
        </Modal>
      )}
    </>
  );
};

export const ReviewShell = ({
  header,
  date,
  pill,
  children,
  actions,
}: {
  header?: ReactNode;
  date?: string;
  pill: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) => (
  <Card className="p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 text-sm">
        {header && <div className="text-[#2F3A2F]">{header}</div>}
        {date && <p className="text-xs text-[#2F3A2F]/50">{prettyStamp(date)}</p>}
      </div>
      {pill}
    </div>
    <div className="mt-3 space-y-3">{children}</div>
    {actions && (
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#2F3A2F]/10 pt-3">
        {actions}
      </div>
    )}
  </Card>
);

export const StoryReviewCard = ({
  story,
  storeName,
  storeId,
  busy = false,
  onApprove,
  onReject,
}: {
  story: SolicitudHistoriaProducto;
  storeName?: string;
  storeId?: string;
  busy?: boolean;
  onApprove: (story: SolicitudHistoriaProducto) => void | Promise<void>;
  onReject: (story: SolicitudHistoriaProducto, reason: string) => void | Promise<void>;
}) => {
  const status = getStoryStatus(story.estado);
  const pending = isPendingStory(story.estado);
  const safeMediaUrl = safeHttpUrl(story.mediaUrl);

  return (
    <ReviewShell
      header={
        storeId && storeName ? (
          <StoreLink id={storeId} name={storeName} />
        ) : storeName ? (
          <span className="font-bold text-[#2F3A2F]">{storeName}</span>
        ) : (
          <span className="font-mono text-xs font-semibold text-[#6B7A6B]">
            {story.codigoHistoria}
          </span>
        )
      }
      date={story.fechaCreacion}
      pill={<Pill tone={status.tone}>{status.label}</Pill>}
      actions={
        pending ? (
          <ReviewActions
            busy={busy}
            approveLabel="Publicar historia"
            approveTitle={`Publicar historia ${story.codigoHistoria}`}
            approveSubtitle="La historia se mostrará junto al producto en la plataforma."
            onApprove={() => onApprove(story)}
            onReject={(reason) => onReject(story, reason)}
            reasonTitle={`Rechazar historia ${story.codigoHistoria}`}
            reasonHint="Ej: amplía el origen del producto e indica la experiencia del equipo."
          />
        ) : undefined
      }
    >
      <p className="text-sm font-bold text-[#2F3A2F]">
        {story.codigoHistoria} · {story.nombreProducto}
      </p>
      <p className="rounded-2xl bg-[#F7F5EC] p-3.5 text-[13px] italic leading-relaxed text-[#2F3A2F]/80">
        “{story.historiaPropuesta}”
      </p>
      {safeMediaUrl && (
        <a
          href={safeMediaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-xs font-semibold text-[#4A6B4E] hover:underline"
        >
          Ver recurso multimedia adjunto
        </a>
      )}
      {story.observacionesAdmin && (
        <p className="rounded-2xl bg-[#D9E7D6]/60 p-3 text-xs leading-relaxed text-[#355238]">
          <b>Observaciones:</b> {story.observacionesAdmin}
        </p>
      )}
    </ReviewShell>
  );
};
