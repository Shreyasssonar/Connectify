import { Button } from "@heroui/react";
import { ClockIcon } from "lucide-react";

export function GuestWaitingRoom({ meetingTitle, hostName, displayName, onLeave }) {
  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-accent-soft text-accent">
        <ClockIcon className="size-7 animate-pulse" />
      </div>
      <div>
        <h2 className="text-lg font-bold">Waiting for host approval</h2>
        <p className="mt-1 text-sm text-muted">
          Hi <span className="font-semibold text-foreground">{displayName}</span>,{" "}
          {hostName || "the host"} will admit you into{" "}
          <span className="font-semibold text-foreground">{meetingTitle}</span> shortly.
        </p>
      </div>
      <Button variant="ghost" size="sm" onPress={onLeave}>
        Leave Waiting Room
      </Button>
    </div>
  );
}
