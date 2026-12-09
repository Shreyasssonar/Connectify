export function GuestParticipantItem({ participant }) {
  const isGuest = participant.participantType === "GUEST";
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/70 px-3 py-2 text-xs">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-bold text-accent">
          {(participant.displayName || "G")[0].toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold">{participant.displayName}</p>
          <p className="text-[10px] text-muted">{isGuest ? "Guest" : participant.role}</p>
        </div>
      </div>
      <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
        {participant.status}
      </span>
    </div>
  );
}
