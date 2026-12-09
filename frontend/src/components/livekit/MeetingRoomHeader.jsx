import { LockIcon, UsersIcon } from "lucide-react";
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
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-zinc-900/90 px-4 py-3 text-white">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-base font-bold">{title}</h1>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
            {status}
          </span>
          {isLocked ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
              <LockIcon className="size-3" /> Locked
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-3 text-xs">
        <MeetingConnectionStatus state={connectionState} />
        <span className="inline-flex items-center gap-1 text-zinc-300">
          <UsersIcon className="size-3.5" />
          {participantCount}
        </span>
        <span className="tabular-nums text-zinc-400">{formatDuration(elapsed)}</span>
      </div>
    </header>
  );
}
