import { Avatar, Button } from "@heroui/react";
import { PhoneOffIcon } from "lucide-react";
import { useCallStore } from "../../store/useCallStore";
import { getInitials } from "../../hooks/useSelectedConversation";

export function OutgoingCallModal() {
  const callState = useCallStore((state) => state.callState);
  const activeCall = useCallStore((state) => state.activeCall);
  const cancelOutgoingCall = useCallStore((state) => state.cancelOutgoingCall);

  if (callState !== "OUTGOING" || !activeCall) return null;

  const peer = activeCall.peer || {};

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Outgoing call"
    >
      <div className="w-full max-w-sm rounded-3xl border border-border bg-background p-6 text-center shadow-2xl">
        <Avatar className="mx-auto mb-3 size-20">
          <Avatar.Image alt={peer.name || peer.fullName} src={peer.avatarUrl || peer.profilePic} />
          <Avatar.Fallback className="text-lg font-semibold">
            {getInitials(peer.name || peer.fullName || "U")}
          </Avatar.Fallback>
        </Avatar>

        <h2 className="text-lg font-bold">{peer.name || peer.fullName || "Calling..."}</h2>
        <p className="mt-1 text-sm text-muted">
          {activeCall.callType === "VIDEO" ? "Video calling..." : "Calling..."}
        </p>

        <div className="mt-6 flex justify-center">
          <Button
            variant="danger"
            isIconOnly
            aria-label="Cancel call"
            onPress={cancelOutgoingCall}
            className="size-14 rounded-full"
          >
            <PhoneOffIcon className="size-6" />
          </Button>
        </div>
      </div>
    </div>
  );
}
