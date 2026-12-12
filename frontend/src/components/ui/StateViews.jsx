import { AlertTriangleIcon, LoaderIcon, RotateCcwIcon } from "lucide-react";

export function Skeleton({ className = "" }) {
  return (
    <div
      aria-hidden
      className={`animate-pulse rounded-[8px] bg-[var(--bg-surface-elevated)] ${className}`}
    />
  );
}

export function CardGridSkeleton({ count = 4, cols = "sm:grid-cols-2" }) {
  return (
    <div className={`grid grid-cols-1 gap-4 ${cols}`} aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="ca-glass-card flex flex-col gap-3 p-4"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="size-11 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
    </div>
  );
}

export function LoadingState({ label = "Loading..." }) {
  return (
    <div className="ca-glass-card flex items-center justify-center gap-2.5 py-12 text-sm text-[var(--text-secondary)]">
      <LoaderIcon className="size-4 animate-spin text-[var(--accent-primary)]" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action = null }) {
  return (
    <div className="ca-glass-card flex flex-col items-center gap-3 px-6 py-12 text-center">
      {Icon ? (
        <div className="flex size-12 items-center justify-center rounded-2xl bg-[var(--bg-canvas)] text-[var(--text-muted)]">
          <Icon className="size-6" aria-hidden />
        </div>
      ) : null}
      <div className="max-w-xs space-y-1">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
        {description ? (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description = "We could not load this content. Please try again.",
  onRetry = null,
}) {
  return (
    <div
      role="alert"
      className="ca-glass-card flex flex-col items-center gap-3 border-[var(--status-live)]/30 px-6 py-10 text-center"
    >
      <div className="flex size-11 items-center justify-center rounded-2xl bg-[var(--status-live)]/15 text-[var(--status-live)]">
        <AlertTriangleIcon className="size-5" aria-hidden />
      </div>
      <div className="max-w-xs space-y-1">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{description}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-hover)]"
        >
          <RotateCcwIcon className="size-3.5" />
          Retry
        </button>
      ) : null}
    </div>
  );
}
