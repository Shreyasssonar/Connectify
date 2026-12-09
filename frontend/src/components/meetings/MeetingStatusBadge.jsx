const STATUS_STYLES = {
  LIVE: "bg-success/15 text-success",
  SCHEDULED: "bg-accent-soft text-accent",
  ENDED: "bg-surface text-muted",
  CANCELLED: "bg-danger/15 text-danger",
  EXPIRED: "bg-amber-500/15 text-amber-500",
};

export function MeetingStatusBadge({ status }) {
  const style = STATUS_STYLES[status] || "bg-surface text-muted";
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${style}`}>
      {status}
    </span>
  );
}
