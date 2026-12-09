import { Button } from "@heroui/react";
import { useLocalParticipant } from "@livekit/components-react";
import { MicIcon, MicOffIcon, PhoneOffIcon, VideoIcon, VideoOffIcon } from "lucide-react";
import toast from "react-hot-toast";

export function MeetingMediaControls({ permissions = {}, onRequestLeave }) {
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();

  const canMic = permissions.canUseMicrophone !== false;
  const canCam = permissions.canUseCamera !== false;

  const toggleMic = async () => {
    if (!canMic) {
      toast.error("Host has disabled microphone for your role");
      return;
    }
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch {
      toast.error("Unable to access microphone. Check browser permissions.");
    }
  };

  const toggleCamera = async () => {
    if (!canCam) {
      toast.error("Host has disabled camera for your role");
      return;
    }
    try {
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch {
      toast.error("Unable to access camera. Check browser permissions.");
    }
  };

  return (
    <footer className="flex items-center justify-center gap-3 border-t border-white/10 bg-zinc-900/95 px-4 py-3">
      <Button
        variant={isMicrophoneEnabled ? "secondary" : "danger"}
        isIconOnly
        isDisabled={!canMic}
        aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
        onPress={toggleMic}
        className="size-12 rounded-full"
      >
        {isMicrophoneEnabled ? <MicIcon className="size-5" /> : <MicOffIcon className="size-5" />}
      </Button>

      <Button
        variant={isCameraEnabled ? "secondary" : "danger"}
        isIconOnly
        isDisabled={!canCam}
        aria-label={isCameraEnabled ? "Turn off camera" : "Turn on camera"}
        onPress={toggleCamera}
        className="size-12 rounded-full"
      >
        {isCameraEnabled ? <VideoIcon className="size-5" /> : <VideoOffIcon className="size-5" />}
      </Button>

      <Button
        variant="danger"
        isIconOnly
        aria-label="Leave meeting"
        onPress={onRequestLeave}
        className="size-12 rounded-full"
      >
        <PhoneOffIcon className="size-5" />
      </Button>
    </footer>
  );
}
