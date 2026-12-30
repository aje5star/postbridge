"use client";

import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, Inbox, X, AlertTriangle, XCircle } from "lucide-react";

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`spinner ${className}`} aria-hidden="true" />;
}

export function PageLoader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm" style={{ color: "var(--muted)" }} role="status">
      <Spinner className="!w-6 !h-6" />
      <span>{label}…</span>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

type AlertKind = "success" | "error" | "info" | "warning";
export function Alert({ kind = "info", title, children, onClose, action }: { kind?: AlertKind; title?: string; children?: ReactNode; onClose?: () => void; action?: ReactNode }) {
  const map: Record<AlertKind, { cls: string; Icon: typeof Info }> = {
    success: { cls: "badge-green", Icon: CheckCircle2 },
    error: { cls: "badge-red", Icon: AlertCircle },
    info: { cls: "badge-blue", Icon: Info },
    warning: { cls: "badge-amber", Icon: AlertTriangle },
  };
  const { cls, Icon } = map[kind];
  return (
    <div className={`badge ${cls} !rounded-xl !px-3.5 !py-2.5 !text-[0.82rem] !font-medium w-full !whitespace-normal !items-start !justify-start gap-2.5 !leading-relaxed`} role={kind === "error" ? "alert" : "status"}>
      <Icon size={16} className="mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        {title && <div className="font-semibold">{title}</div>}
        {children}
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onClose && (
        <button type="button" onClick={onClose} className="shrink-0 opacity-70 hover:opacity-100" aria-label="Dismiss">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-3 py-12 px-6">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center border" style={{ background: "var(--surface-2)", color: "var(--muted)" }}>
        {icon ?? <Inbox size={22} />}
      </div>
      <div>
        <p className="font-semibold">{title}</p>
        {description && <p className="text-sm mt-1 max-w-md" style={{ color: "var(--muted)" }}>{description}</p>}
      </div>
      {action}
    </div>
  );
}

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "badge" },
  pending: { label: "Pending", cls: "badge badge-blue" },
  scheduled: { label: "Scheduled", cls: "badge badge-violet" },
  processing: { label: "Processing", cls: "badge badge-amber" },
  publishing: { label: "Publishing", cls: "badge badge-amber" },
  published: { label: "Published", cls: "badge badge-green" },
  failed: { label: "Failed", cls: "badge badge-red" },
  cancelled: { label: "Cancelled", cls: "badge" },
  canceled: { label: "Cancelled", cls: "badge" },
  connected: { label: "Connected", cls: "badge badge-green" },
  needs_reauth: { label: "Needs reconnect", cls: "badge badge-amber" },
  error: { label: "Error", cls: "badge badge-red" },
  disconnected: { label: "Disconnected", cls: "badge" },
  active: { label: "Active", cls: "badge badge-green" },
  trialing: { label: "Trialing", cls: "badge badge-blue" },
  past_due: { label: "Past due", cls: "badge badge-amber" },
  setup_required: { label: "Setup required", cls: "badge badge-amber" },
  ready: { label: "Ready", cls: "badge badge-green" },
  succeeded: { label: "Succeeded", cls: "badge badge-green" },
  started: { label: "Started", cls: "badge badge-blue" },
  queued: { label: "Queued", cls: "badge badge-blue" },
  completed: { label: "Completed", cls: "badge badge-green" },
  pro: { label: "Pro", cls: "badge badge-violet" },
  free: { label: "Free", cls: "badge" },
  valid: { label: "Token valid", cls: "badge badge-green" },
  expiring: { label: "Expires soon", cls: "badge badge-amber" },
  expired: { label: "Token expired", cls: "badge badge-red" },
  unknown: { label: "Token active", cls: "badge" },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = STATUS_MAP[status] ?? { label: status, cls: "badge" };
  return <span className={s.cls}>{label ?? s.label}</span>;
}

export function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`card-solid relative w-full ${wide ? "max-w-2xl" : "max-w-md"} max-h-[90vh] overflow-y-auto scrollbar-thin p-5 sm:p-6 animate-fade-up`} style={{ boxShadow: "var(--shadow-glow)" }}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold">{title}</h2>
          <button type="button" className="btn btn-ghost btn-sm !p-1.5" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ProgressBar({ value, max, tone = "blue" }: { value: number; max: number; tone?: "blue" | "amber" | "red" }) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100));
  const bg = tone === "red" ? "linear-gradient(90deg,#fb7185,#f43f5e)" : tone === "amber" ? "linear-gradient(90deg,#fbbf24,#f97316)" : undefined;
  return (
    <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <span style={{ width: `${pct}%`, background: bg }} />
    </div>
  );
}

export function ConfirmButton({
  onConfirm,
  children,
  confirmLabel = "Confirm",
  title,
  description,
  className = "btn btn-danger btn-sm",
  disabled,
}: {
  onConfirm: () => Promise<void> | void;
  children: ReactNode;
  confirmLabel?: string;
  title?: string;
  description?: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={className}
      disabled={disabled}
      onClick={() => {
        if (typeof window !== "undefined" && window.confirm(`${title ?? "Are you sure?"}${description ? `\n\n${description}` : ""}`)) {
          void onConfirm();
        }
      }}
    >
      {children}
    </button>
  );
}

export function SectionTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
      <div>
        <h2 className="font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export type { ReactNode };
export const _icons = { XCircle };
