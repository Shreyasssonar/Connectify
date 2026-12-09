import { useCallStore } from "../../store/useCallStore";
import { AudioCallScreen } from "./AudioCallScreen";
import { VideoCallScreen } from "./VideoCallScreen";

export function ActiveCallScreen() {
  const callState = useCallStore((state) => state.callState);
  const activeCall = useCallStore((state) => state.activeCall);
  const localStream = useCallStore((state) => state.localStream);
  const remoteStream = useCallStore((state) => state.remoteStream);
  const callDuration = useCallStore((state) => state.callDuration);
  const connectionStatus = useCallStore((state) => state.connectionStatus);
  const isMuted = useCallStore((state) => state.isMuted);
  const isCameraOff = useCallStore((state) => state.isCameraOff);
  const remoteMediaState = useCallStore((state) => state.remoteMediaState);
  const toggleMute = useCallStore((state) => state.toggleMute);
  const toggleCamera = useCallStore((state) => state.toggleCamera);
  const switchCamera = useCallStore((state) => state.switchCamera);
  const endCall = useCallStore((state) => state.endCall);

  if (callState !== "CONNECTED" || !activeCall) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-zinc-950"
      role="dialog"
      aria-modal="true"
      aria-label="Active call"
    >
      {activeCall.callType === "VIDEO" ? (
        <VideoCallScreen
          peer={activeCall.peer}
          localStream={localStream}
          remoteStream={remoteStream}
          duration={callDuration}
          connectionStatus={connectionStatus}
          isMuted={isMuted}
          isCameraOff={isCameraOff}
          onToggleMute={toggleMute}
          onToggleCamera={toggleCamera}
          onSwitchCamera={switchCamera}
          onEndCall={endCall}
        />
      ) : (
        <AudioCallScreen
          peer={activeCall.peer}
          remoteStream={remoteStream}
          duration={callDuration}
          connectionStatus={connectionStatus}
          isMuted={isMuted}
          remoteMediaState={remoteMediaState}
          onToggleMute={toggleMute}
          onEndCall={endCall}
        />
      )}
    </div>
  );
}
