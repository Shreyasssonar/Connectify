import { Button } from "@heroui/react";
import { LogOutIcon, VideoIcon } from "lucide-react";
import { GuestPermissionStatus } from "./GuestPermissionStatus";
import { GuestParticipantList } from "./GuestParticipantList";

export function GuestMeetingLobby({ meeting, guest, participants, onEnterMediaRoom, onLeave }) {
  return (
    <div className="space-y-4 text-left">
      <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
        <div>
          <h2 className="text-lg font-bold">{meeting?.title}</h2>
          <p className="text-xs text-muted">
            Joined as <span className="font-semibold text-foreground">{guest?.displayName}</span>{" "}
            (Guest)
          </p>
        </div>
        <Button variant="ghost" size="sm" onPress={onLeave}>
          <LogOutIcon className="size-3.5 text-danger" />
          <span className="text-danger">Leave</span>
        </Button>
      </div>

      <GuestPermissionStatus permissions={guest?.permissions} />
      {onEnterMediaRoom ? (
        <Button variant="primary" fullWidth onPress={onEnterMediaRoom}>
          <VideoIcon className="size-4" /> Join Audio & Video Room
        </Button>
      ) : null}
      <GuestParticipantList participants={participants} />
    </div>
  );
}
