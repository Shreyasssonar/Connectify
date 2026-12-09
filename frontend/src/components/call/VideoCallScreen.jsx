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
    <div className="relative flex flex-1 flex-col overflow-hidden">
      <RemoteVideo stream={remoteStream} peerName={peerName} className="size-full flex-1" />

      <div className="absolute left-4 top-4 rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
        {peerName} • {connectionStatus === "connected" ? formatDuration(duration) : connectionStatus}
      </div>

      <LocalVideo
        stream={localStream}
        isCameraOff={isCameraOff}
        className="absolute bottom-24 right-4 h-36 w-26 shadow-xl sm:h-44 sm:w-32"
      />

      <div className="absolute inset-x-0 bottom-6 flex justify-center">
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
