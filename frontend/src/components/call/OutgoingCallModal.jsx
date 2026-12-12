import { Avatar, Button } from "@heroui/react";
import { PhoneIcon, PhoneOffIcon, VideoIcon } from "lucide-react";
import { useEffect } from "react";
import { useCallStore } from "../../store/useCallStore";
import { getInitials } from "../../hooks/useSelectedConversation";

export function OutgoingCallModal() {
  const callState = useCallStore((state) => state.callState);
  const activeCall = useCallStore((state) => state.activeCall);
  const cancelOutgoingCall = useCallStore((state) => state.cancelOutgoingCall);

  useEffect(() => {
    if (callState !== "OUTGOING" || !activeCall) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") cancelOutgoingCall();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [callState, activeCall, cancelOutgoingCall]);

  if (callState !== "OUTGOING" || !activeCall) return null;

  const peer = activeCall.peer || {};
  const isVideo = activeCall.callType === "VIDEO";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Outgoing call"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-6 text-center text-[var(--text-primary)] shadow-2xl">
        <div className="mx-auto mb-4 flex size-20 items-center justify-center rounded-full ring-4 ring-[var(--accent-primary)]/25">
          <Avatar className="size-18">
            <Avatar.Image alt={peer.name || peer.fullName} src={peer.avatarUrl || peer.profilePic} />
            <Avatar.Fallback className="bg-[var(--accent-primary)]/20 text-lg font-semibold">
              {getInitials(peer.name || peer.fullName || "U")}
            </Avatar.Fallback>
          </Avatar>
        </div>

        <h2 className="text-lg font-semibold">{peer.name || peer.fullName || "Calling..."}</h2>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-[var(--text-secondary)]">
          {isVideo ? (
            <VideoIcon className="size-4 text-[var(--accent-primary)]" />
          ) : (
            <PhoneIcon className="size-4 text-[var(--accent-primary)]" />
          )}
          <span>{isVideo ? "Video calling..." : "Ringing..."}</span>
        </p>

        <div className="mt-6 flex flex-col items-center gap-1.5">
          <Button
            variant="danger"
            isIconOnly
            aria-label="Cancel call"
            onPress={cancelOutgoingCall}
            className="size-14 rounded-full bg-[var(--status-live)] text-white"
          >
            <PhoneOffIcon className="size-6" />
          </Button>
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">Cancel</span>
        </div>
      </div>
    </div>
  );
}
