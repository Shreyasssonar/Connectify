import { Avatar } from "@heroui/react";
import { useEffect, useRef } from "react";
import { getInitials } from "../../hooks/useSelectedConversation";
import { CallControls } from "./CallControls";

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AudioCallScreen({
  peer,
  remoteStream,
  duration,
  connectionStatus,
  isMuted,
  remoteMediaState,
  onToggleMute,
  onEndCall,
}) {
  const audioRef = useRef(null);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream]);

  const peerName = peer?.name || peer?.fullName || "Participant";

  return (
    <div className="ca-aurora-canvas flex flex-1 flex-col items-center justify-between p-6 text-[var(--ca-text-primary)]">
      <audio ref={audioRef} autoPlay playsInline />

      <div className="mt-8 flex flex-col items-center gap-2 text-center">
        <span className="ca-glass-card inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-[var(--ca-accent-cyan)]">
          <span className="size-2 animate-pulse rounded-full bg-[var(--ca-success)]" />
          {connectionStatus === "connected" ? formatDuration(duration) : connectionStatus}
        </span>
      </div>

      <div className="flex flex-col items-center text-center">
        <div className="relative mb-5">
          <div
            aria-hidden
            className="absolute -inset-4 rounded-full bg-[var(--ca-accent-primary)]/20 blur-2xl"
          />
          <Avatar className="relative size-32 ring-4 ring-[var(--ca-glass-border-strong)] shadow-2xl">
            <Avatar.Image alt={peerName} src={peer?.avatarUrl || peer?.profilePic} />
            <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/25 text-3xl font-bold">
              {getInitials(peerName)}
            </Avatar.Fallback>
          </Avatar>
        </div>
        <h2 className="text-2xl font-bold tracking-tight">{peerName}</h2>
        <p className="mt-1 text-xs text-[var(--ca-text-secondary)]">
          {connectionStatus === "connected" ? "Voice call connected" : "Connecting audio..."}
        </p>
        {remoteMediaState?.audioEnabled === false ? (
          <p className="mt-2 rounded-full bg-amber-500/15 px-3 py-0.5 text-xs font-medium text-amber-400">
            Participant muted
          </p>
        ) : null}
      </div>

      <CallControls
        callType="AUDIO"
        isMuted={isMuted}
        onToggleMute={onToggleMute}
        onEndCall={onEndCall}
      />
    </div>
  );
}
