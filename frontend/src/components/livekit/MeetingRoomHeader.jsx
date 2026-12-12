import { LockIcon, SparklesIcon, UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { MeetingConnectionStatus } from "./MeetingConnectionStatus";

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function MeetingRoomHeader({
  title = "Meeting",
  status = "LIVE",
  isLocked = false,
  connectionState,
  participantCount = 1,
}) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-[var(--text-primary)]">
      <div className="flex min-w-0 items-center gap-2.5">
        <h1 className="truncate text-base font-semibold tracking-[-0.01em]">{title}</h1>
        <span className="text-[var(--text-muted)]" aria-hidden>•</span>
        <span className="nexus-tabular text-[13px] font-medium text-[var(--text-secondary)]">
          {formatDuration(elapsed)}
        </span>
        <span className="hidden text-[var(--text-muted)] sm:inline" aria-hidden>•</span>
        <span className="hidden text-xs font-medium text-[var(--text-secondary)] sm:inline">
          1080p HD
        </span>
        <span
          className={[
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            status === "LIVE"
              ? "bg-[var(--status-live)]/20 text-[var(--status-live)]"
              : "bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)]",
          ].join(" ")}
        >
          {status === "LIVE" ? (
            <span className="size-1.5 rounded-full bg-[var(--status-live)]" aria-hidden />
          ) : null}
          {status}
        </span>
        {isLocked ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
            <LockIcon className="size-3" /> Locked
          </span>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 text-xs">
        <span className="nexus-ai-badge hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium sm:inline-flex">
          <SparklesIcon className="size-3 text-[#A855F7]" />
          <span>AI Ready</span>
        </span>
        <MeetingConnectionStatus state={connectionState} />
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
          <UsersIcon className="size-3.5" />
          <span className="nexus-tabular">{participantCount}</span>
        </span>
      </div>
    </header>
  );
}
