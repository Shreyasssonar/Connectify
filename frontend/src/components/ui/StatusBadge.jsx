const STATUS_STYLES = {
  online: {
    dot: "bg-[var(--ca-success)]",
    pill: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25",
    label: "Online",
  },
  offline: {
    dot: "bg-[var(--ca-text-muted)]",
    pill: "bg-white/5 text-[var(--ca-text-muted)] border-[var(--ca-glass-border)]",
    label: "Offline",
  },
  away: {
    dot: "bg-[var(--ca-warning)]",
    pill: "bg-amber-500/15 text-amber-400 border-amber-500/25",
    label: "Away",
  },
  busy: {
    dot: "bg-[var(--ca-danger)]",
    pill: "bg-rose-500/15 text-rose-400 border-rose-500/25",
    label: "Busy",
  },
  unread: {
    dot: "bg-[var(--ca-accent-primary)]",
    pill: "ca-btn-gradient border-transparent text-white",
    label: "Unread",
  },
  admin: {
    dot: "bg-[var(--ca-accent-secondary)]",
    pill: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    label: "Admin",
  },
  owner: {
    dot: "bg-amber-400",
    pill: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    label: "Owner",
  },
  guest: {
    dot: "bg-[var(--ca-accent-cyan)]",
    pill: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    label: "Guest",
  },
};

export function StatusBadge({ variant = "online", label, showDot = true, className = "" }) {
  const style = STATUS_STYLES[variant] || STATUS_STYLES.offline;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-none ${style.pill} ${className}`}
    >
      {showDot ? <span className={`size-1.5 rounded-full ${style.dot}`} aria-hidden /> : null}
      <span>{label ?? style.label}</span>
    </span>
  );
}
