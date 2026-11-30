import { useEffect, type ReactNode } from 'react';
import { Loader2, X, AlertTriangle } from 'lucide-react';
import type { EventStatus } from '../lib/types';

export function Spinner({ className = '' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-label="Loading" />;
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center text-gold-400">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  live: 'bg-emerald-100 text-emerald-700',
  closed: 'bg-amber-100 text-amber-800',
  archived: 'bg-slate-200 text-slate-600',
  ready: 'bg-sky-100 text-sky-700',
  active: 'bg-emerald-100 text-emerald-700',
};

export function Badge({ status, children }: { status?: EventStatus | string; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[status ?? 'draft'] ?? STATUS_STYLES.draft}`}>
      {children ?? status}
    </span>
  );
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border-2 border-gold-400/80 bg-cream-50 text-navy-900 shadow-[0_0_40px_rgba(56,140,255,0.35)] sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <div className="sticky top-0 flex items-center justify-between border-b border-gold-400/40 bg-cream-50 px-5 py-3">
          <h2 className="text-base font-bold text-navy-900">{title}</h2>
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="text-sm text-navy-800">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>
          {busy && <Spinner className="h-4 w-4" />}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/**
 * NTT DATA wordmark on a transparent background.
 * tone="light" is the white logo for navy surfaces; tone="dark" is the NTT-blue logo for cream/white cards.
 */
export function BrandBadge({ className = 'h-9', tone = 'light' }: { className?: string; tone?: 'light' | 'dark' }) {
  const file = tone === 'light' ? 'ntt-data-logo-white.png' : 'ntt-data-logo-blue.png';
  return (
    <img
      src={`${import.meta.env.BASE_URL}${file}`}
      alt="NTT DATA"
      draggable={false}
      className={`w-auto shrink-0 select-none ${tone === 'light' ? 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]' : ''} ${className}`}
    />
  );
}

/** NTT DATA logo, a divider and the LivePulse mark: the same lockup, top-left, on every screen. */
export function BrandLockup({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <BrandBadge className="h-8 sm:h-9" />
      <span aria-hidden className="h-7 w-px bg-white/30" />
      <Logo light />
    </span>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-lg font-bold ${light ? 'text-white' : 'text-navy-900'}`}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gold-500 shadow-[0_0_14px_rgba(247,179,43,0.45)]">
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" stroke="#071c4a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 17h5l3-8 5 15 3-9 2 2h7" />
        </svg>
      </span>
      LivePulse
    </span>
  );
}
