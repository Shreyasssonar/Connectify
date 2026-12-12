import { LocalVideo } from "./LocalVideo";
import { RemoteVideo } from "./RemoteVideo";
import { CallControls } from "./CallControls";

function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VideoCallScreen({
  peer,
  localStream,
  remoteStream,
  duration,
  connectionStatus,
  isMuted,
  isCameraOff,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onEndCall,
}) {
  const peerName = peer?.name || peer?.fullName || "Participant";

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#040f0c]">
      <RemoteVideo stream={remoteStream} peerName={peerName} className="size-full flex-1" />

      <div className="ca-glass-elevated absolute left-4 top-4 flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white">
        <span className="size-2 rounded-full bg-[var(--ca-success)]" />
        <span>{peerName}</span>
        <span className="text-white/60">•</span>
        <span className="tabular-nums">
          {connectionStatus === "connected" ? formatDuration(duration) : connectionStatus}
        </span>
      </div>

      <LocalVideo
        stream={localStream}
        isCameraOff={isCameraOff}
        className="absolute bottom-24 right-4 h-36 w-26 overflow-hidden rounded-2xl border border-[var(--ca-glass-border-strong)] shadow-2xl sm:h-44 sm:w-32"
      />

      <div className="absolute inset-x-0 bottom-6 flex justify-center px-4">
        <CallControls
          callType="VIDEO"
          isMuted={isMuted}
          isCameraOff={isCameraOff}
          onToggleMute={onToggleMute}
          onToggleCamera={onToggleCamera}
          onSwitchCamera={onSwitchCamera}
          onEndCall={onEndCall}
        />
      </div>
    </div>
  );
}
