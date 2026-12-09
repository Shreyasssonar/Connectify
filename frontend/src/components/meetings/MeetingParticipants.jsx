import { Avatar } from "@heroui/react";
import { CrownIcon, ShieldIcon } from "lucide-react";
import { getInitials } from "../../hooks/useSelectedConversation";
import { formatMessageTime } from "../../lib/utils";

export function MeetingParticipants({
  participants = [],
  myRole,
  currentUserId,
  onPromote,
  onDemote,
  onRemove,
}) {
  const isHost = myRole === "HOST";
  const canRemove = myRole === "HOST" || myRole === "CO_HOST";

  return (
    <div className="space-y-2">
      {participants.map((p) => {
        const isMe = String(p.userId) === String(currentUserId);
        return (
          <div
            key={p._id || p.userId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface/50 px-3 py-2 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar className="size-8 shrink-0">
                <Avatar.Image alt={p.fullName} src={p.profilePic} />
                <Avatar.Fallback>{getInitials(p.fullName)}</Avatar.Fallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {p.fullName} {isMe ? "(You)" : ""}
                </p>
                <p className="text-[11px] text-muted">
                  Status: {p.status}
                  {p.joinedAt ? ` • Joined ${formatMessageTime(p.joinedAt)}` : ""}
                  {p.attendanceDurationSeconds > 0
                    ? ` • ${Math.round(p.attendanceDurationSeconds / 60)}m`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {p.role === "HOST" ? (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                  <CrownIcon className="size-3" /> Host
                </span>
              ) : p.role === "CO_HOST" ? (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">
                  <ShieldIcon className="size-3" /> Co-Host
                </span>
              ) : null}

              {!isMe && isHost && p.role !== "HOST" && p.status !== "REMOVED" ? (
                <button
                  type="button"
                  onClick={() =>
                    p.role === "CO_HOST" ? onDemote?.(p.userId) : onPromote?.(p.userId)
                  }
                  className="rounded px-1.5 py-0.5 text-[11px] text-accent hover:bg-background"
                >
                  {p.role === "CO_HOST" ? "Demote" : "Make Co-Host"}
                </button>
              ) : null}

              {!isMe &&
              canRemove &&
              p.role !== "HOST" &&
              !(myRole === "CO_HOST" && p.role === "CO_HOST") &&
              p.status !== "REMOVED" ? (
                <button
                  type="button"
                  onClick={() => onRemove?.(p.userId)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-danger hover:bg-background"
                >
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
