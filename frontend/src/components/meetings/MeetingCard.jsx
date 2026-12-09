import { Button } from "@heroui/react";
import { CalendarIcon, CopyIcon, ExternalLinkIcon, UsersIcon } from "lucide-react";
import toast from "react-hot-toast";
import { Link } from "react-router";
import { MeetingStatusBadge } from "./MeetingStatusBadge";

function formatMeetingDateTime(iso, timeZone) {
  if (!iso) return "Instant";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timeZone || "UTC",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function MeetingCard({
  meeting,
  onJoin,
  onEdit,
  onCancel,
  onAccept,
  onDecline,
}) {
  const isHost = meeting.myRole === "HOST";
  const canEdit = isHost || (meeting.myRole === "CO_HOST" && meeting.settings?.allowCoHostsToEdit !== false);
  const isInactive = ["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status);

  const handleCopyLink = () => {
    const link = `${window.location.origin}/meetings/join/${meeting.meetingCode}`;
    navigator.clipboard?.writeText(link);
    toast.success("Meeting link copied");
  };

  return (
    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface/60 p-4">
      <div className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <Link
            to={`/meetings/${meeting._id}`}
            className="text-base font-semibold hover:text-accent hover:underline"
          >
            {meeting.title}
          </Link>
          <MeetingStatusBadge status={meeting.status} />
        </div>

        {meeting.description ? (
          <p className="line-clamp-2 text-xs text-muted">{meeting.description}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1">
            <CalendarIcon className="size-3.5" />
            {formatMeetingDateTime(meeting.scheduledStartAt, meeting.timezone)} ({meeting.timezone})
          </span>
          <span className="inline-flex items-center gap-1">
            <UsersIcon className="size-3.5" />
            {meeting.participantCount || 1} participants
          </span>
          <span>Host: {meeting.host?.fullName || "Host"}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {meeting.myStatus === "INVITED" && !isInactive ? (
          <>
            <Button variant="primary" size="sm" onPress={() => onAccept?.(meeting._id)}>
              Accept
            </Button>
            <Button variant="ghost" size="sm" onPress={() => onDecline?.(meeting._id)}>
              Decline
            </Button>
          </>
        ) : null}

        {!isInactive ? (
          <Button variant="primary" size="sm" onPress={() => onJoin?.(meeting._id)}>
            Join
          </Button>
        ) : null}

        <Button variant="ghost" size="sm" onPress={handleCopyLink}>
          <CopyIcon className="size-3.5" /> Copy Link
        </Button>

        <Link
          to={`/meetings/${meeting._id}`}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-accent hover:bg-background"
        >
          Details <ExternalLinkIcon className="size-3" />
        </Link>

        {canEdit && !isInactive ? (
          <Button variant="ghost" size="sm" onPress={() => onEdit?.(meeting)}>
            Edit
          </Button>
        ) : null}

        {isHost && !isInactive ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              if (window.confirm("Cancel this meeting?")) onCancel?.(meeting._id);
            }}
          >
            <span className="text-danger">Cancel</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
