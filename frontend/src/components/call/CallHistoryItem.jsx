import { Avatar } from "@heroui/react";
import { PhoneIncomingIcon, PhoneMissedIcon, PhoneOutgoingIcon, VideoIcon } from "lucide-react";
import { getInitials } from "../../hooks/useSelectedConversation";
import { formatMessageTime } from "../../lib/utils";

function formatCallDuration(seconds) {
  if (!seconds) return "";
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function CallHistoryItem({ call, currentUserId }) {
  const isOutgoing = String(call.callerId?._id || call.callerId) === String(currentUserId);
  const peer = isOutgoing ? call.recipientId : call.callerId;
  const isMissed = ["MISSED", "REJECTED", "BUSY", "FAILED"].includes(call.status);

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface/60 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar className="size-9 shrink-0">
          <Avatar.Image alt={peer?.fullName} src={peer?.profilePic} />
          <Avatar.Fallback className="text-xs">{getInitials(peer?.fullName || "U")}</Avatar.Fallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{peer?.fullName || "User"}</p>
          <p className={`flex items-center gap-1 text-xs ${isMissed ? "text-danger" : "text-muted"}`}>
            {isMissed ? (
              <PhoneMissedIcon className="size-3" />
            ) : isOutgoing ? (
              <PhoneOutgoingIcon className="size-3" />
            ) : (
              <PhoneIncomingIcon className="size-3" />
            )}
            <span>{call.status}</span>
            {call.duration > 0 ? <span>• {formatCallDuration(call.duration)}</span> : null}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted">
        {call.callType === "VIDEO" ? <VideoIcon className="size-3.5" /> : null}
        <span>{formatMessageTime(call.createdAt)}</span>
      </div>
    </div>
  );
}
