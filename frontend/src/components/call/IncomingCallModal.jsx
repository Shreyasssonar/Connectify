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
      return undefined;
    }
    const handleKeyDown = (e) => {
      if (e.key === "Escape") rejectIncomingCall();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      callSound.stopIncomingCallRing();
    };
  }, [callState, activeCall, rejectIncomingCall]);

  if (callState !== "INCOMING" || !activeCall) return null;

  const peer = activeCall.peer || {};
  const isVideo = activeCall.callType === "VIDEO";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Incoming call"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-6 text-center text-[var(--text-primary)] shadow-2xl">
        <div className="mx-auto mb-4 flex size-20 items-center justify-center rounded-full ring-4 ring-[var(--accent-primary)]/30">
          <Avatar className="size-18">
            <Avatar.Image alt={peer.fullName} src={peer.profilePic} />
            <Avatar.Fallback className="bg-[var(--accent-primary)]/20 text-lg font-semibold">
              {getInitials(peer.fullName || "U")}
            </Avatar.Fallback>
          </Avatar>
        </div>

        <h2 className="text-lg font-semibold">{peer.fullName || "Incoming Caller"}</h2>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-[var(--text-secondary)]">
          {isVideo ? (
            <VideoIcon className="size-4 text-[var(--accent-primary)]" />
          ) : (
            <PhoneIcon className="size-4 text-[var(--accent-primary)]" />
          )}
          <span>Incoming {isVideo ? "video" : "voice"} call...</span>
        </p>

        <div className="mt-6 flex items-center justify-center gap-6">
          <div className="flex flex-col items-center gap-1.5">
            <Button
              variant="danger"
              isIconOnly
              aria-label="Decline call"
              onPress={rejectIncomingCall}
              className="size-14 rounded-full bg-[var(--status-live)] text-white"
            >
              <PhoneOffIcon className="size-6" />
            </Button>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Decline</span>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <Button
              variant="primary"
              isIconOnly
              aria-label="Accept call"
              onPress={acceptIncomingCall}
              className="size-14 rounded-full bg-[var(--status-online)] text-white"
            >
              {isVideo ? <VideoIcon className="size-6" /> : <PhoneIcon className="size-6" />}
            </Button>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Accept</span>
          </div>
        </div>
      </div>
    </div>
  );
}
