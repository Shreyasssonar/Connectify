import { Avatar, Button } from "@heroui/react";
import { PhoneIcon, PhoneOffIcon, VideoIcon } from "lucide-react";
import { useEffect } from "react";
import { callSound } from "../../lib/callSound";
import { useCallStore } from "../../store/useCallStore";
import { getInitials } from "../../hooks/useSelectedConversation";

export function IncomingCallModal() {
  const callState = useCallStore((state) => state.callState);
  const activeCall = useCallStore((state) => state.activeCall);
  const acceptIncomingCall = useCallStore((state) => state.acceptIncomingCall);
  const rejectIncomingCall = useCallStore((state) => state.rejectIncomingCall);

  useEffect(() => {
    if (callState !== "INCOMING" || !activeCall) {
      callSound.stopIncomingCallRing();
      return;
    }
    return () => {
      callSound.stopIncomingCallRing();
    };
  }, [callState, activeCall]);

  if (callState !== "INCOMING" || !activeCall) return null;

  const peer = activeCall.peer || {};
  const isVideo = activeCall.callType === "VIDEO";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Incoming call"
    >
      <div className="w-full max-w-sm rounded-3xl border border-border bg-background p-6 text-center shadow-2xl">
        <div className="mx-auto mb-3 flex size-20 items-center justify-center rounded-full ring-4 ring-accent/30">
          <Avatar className="size-18">
            <Avatar.Image alt={peer.fullName} src={peer.profilePic} />
            <Avatar.Fallback className="text-lg font-semibold">
              {getInitials(peer.fullName || "U")}
            </Avatar.Fallback>
          </Avatar>
        </div>

        <h2 className="text-lg font-bold">{peer.fullName || "Incoming Caller"}</h2>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted">
          {isVideo ? <VideoIcon className="size-4 text-accent" /> : <PhoneIcon className="size-4 text-accent" />}
          <span>Incoming {isVideo ? "video" : "voice"} call...</span>
        </p>

        <div className="mt-6 flex items-center justify-center gap-6">
          <Button
            variant="danger"
            isIconOnly
            aria-label="Reject call"
            onPress={rejectIncomingCall}
            className="size-14 rounded-full"
          >
            <PhoneOffIcon className="size-6" />
          </Button>
          <Button
            variant="primary"
            isIconOnly
            aria-label="Accept call"
            onPress={acceptIncomingCall}
            className="size-14 rounded-full bg-success text-white"
          >
            {isVideo ? <VideoIcon className="size-6" /> : <PhoneIcon className="size-6" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
