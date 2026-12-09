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
    <div className="flex flex-1 flex-col items-center justify-between p-6 text-white">
      <audio ref={audioRef} autoPlay playsInline />

      <div className="mt-8 text-center">
        <p className="text-xs uppercase tracking-widest text-zinc-400">
          {connectionStatus === "connected" ? formatDuration(duration) : connectionStatus}
        </p>
      </div>

      <div className="flex flex-col items-center text-center">
        <Avatar className="mb-4 size-28 ring-4 ring-white/15">
          <Avatar.Image alt={peerName} src={peer?.avatarUrl || peer?.profilePic} />
          <Avatar.Fallback className="text-2xl font-semibold">
            {getInitials(peerName)}
          </Avatar.Fallback>
        </Avatar>
        <h2 className="text-2xl font-bold">{peerName}</h2>
        {remoteMediaState?.audioEnabled === false ? (
          <p className="mt-2 text-xs text-amber-400">Muted</p>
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
