import { Button } from "@heroui/react";
import {
  MicIcon,
  MicOffIcon,
  PhoneOffIcon,
  RefreshCwIcon,
  VideoIcon,
  VideoOffIcon,
} from "lucide-react";

export function CallControls({
  callType,
  isMuted,
  isCameraOff,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onEndCall,
}) {
  return (
    <div className="ca-glass-elevated flex items-center justify-center gap-3 rounded-full px-5 py-3">
      <Button
        variant={isMuted ? "danger" : "secondary"}
        isIconOnly
        aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
        onPress={onToggleMute}
        className="size-12 rounded-full"
      >
        {isMuted ? <MicOffIcon className="size-5" /> : <MicIcon className="size-5" />}
      </Button>

      {callType === "VIDEO" ? (
        <>
          <Button
            variant={isCameraOff ? "danger" : "secondary"}
            isIconOnly
            aria-label={isCameraOff ? "Enable camera" : "Disable camera"}
            onPress={onToggleCamera}
            className="size-12 rounded-full"
          >
            {isCameraOff ? <VideoOffIcon className="size-5" /> : <VideoIcon className="size-5" />}
          </Button>
          <Button
            variant="secondary"
            isIconOnly
            aria-label="Switch camera"
            onPress={onSwitchCamera}
            className="size-12 rounded-full"
          >
            <RefreshCwIcon className="size-5" />
          </Button>
        </>
      ) : null}

      <Button
        variant="danger"
        isIconOnly
        aria-label="End call"
        onPress={onEndCall}
        className="size-12 rounded-full shadow-lg shadow-rose-500/30"
      >
        <PhoneOffIcon className="size-5" />
      </Button>
    </div>
  );
}
