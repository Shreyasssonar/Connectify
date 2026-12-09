import { Button } from "@heroui/react";
import { useLocalParticipant } from "@livekit/components-react";
import {
  MessageSquareIcon,
  MicIcon,
  MicOffIcon,
  MonitorOffIcon,
  MonitorUpIcon,
  PhoneOffIcon,
  UsersIcon,
  VideoIcon,
  VideoOffIcon,
} from "lucide-react";
import { useEffect } from "react";
import toast from "react-hot-toast";
import { useLiveKitMeetingStore } from "../../store/useLiveKitMeetingStore";

export function MeetingMediaControls({
  permissions = {},
  isGuest = false,
  meetingId = "",
  guestToken = "",
  onRequestLeave,
}) {
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } =
    useLocalParticipant();

  const activeSidebar = useLiveKitMeetingStore((state) => state.activeSidebar);
  const setActiveSidebar = useLiveKitMeetingStore((state) => state.setActiveSidebar);
  const unreadChatCount = useLiveKitMeetingStore((state) => state.unreadChatCount);
  const startScreenShare = useLiveKitMeetingStore((state) => state.startScreenShare);
  const stopScreenShare = useLiveKitMeetingStore((state) => state.stopScreenShare);

  const canMic = permissions.canUseMicrophone !== false;
  const canCam = permissions.canUseCamera !== false;
  const canShare = Boolean(permissions.canShareScreen);

  // Sync browser native "Stop Sharing" button back to backend
  useEffect(() => {
    if (!localParticipant) return;
    const handleUnpublished = (publication) => {
      if (publication?.source === "screen_share") {
        stopScreenShare({ isGuest, meetingId, guestToken });
      }
    };
    localParticipant.on("localTrackUnpublished", handleUnpublished);
    return () => {
      localParticipant.off("localTrackUnpublished", handleUnpublished);
    };
  }, [localParticipant, isGuest, meetingId, guestToken, stopScreenShare]);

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

  const toggleScreenShare = async () => {
    if (isScreenShareEnabled) {
      await localParticipant.setScreenShareEnabled(false);
      await stopScreenShare({ isGuest, meetingId, guestToken });
      return;
    }

    if (!canShare) {
      toast.error("Screen sharing is disabled by the host");
      return;
    }

    const allowed = await startScreenShare({ isGuest, meetingId, guestToken });
    if (!allowed) return;

    try {
      await localParticipant.setScreenShareEnabled(true);
    } catch {
      await stopScreenShare({ isGuest, meetingId, guestToken });
      toast.error("Screen sharing was cancelled or denied by browser");
    }
  };

  return (
    <footer className="flex flex-wrap items-center justify-center gap-2.5 border-t border-white/10 bg-zinc-900/95 px-3 py-3 sm:gap-3">
      <Button
        variant={isMicrophoneEnabled ? "secondary" : "danger"}
        isIconOnly
        isDisabled={!canMic}
        aria-label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
        onPress={toggleMic}
        className="size-11 rounded-full sm:size-12"
      >
        {isMicrophoneEnabled ? <MicIcon className="size-5" /> : <MicOffIcon className="size-5" />}
      </Button>

      <Button
        variant={isCameraEnabled ? "secondary" : "danger"}
        isIconOnly
        isDisabled={!canCam}
        aria-label={isCameraEnabled ? "Turn off camera" : "Turn on camera"}
        onPress={toggleCamera}
        className="size-11 rounded-full sm:size-12"
      >
        {isCameraEnabled ? <VideoIcon className="size-5" /> : <VideoOffIcon className="size-5" />}
      </Button>

      <Button
        variant={isScreenShareEnabled ? "primary" : "secondary"}
        isIconOnly
        isDisabled={!canShare && !isScreenShareEnabled}
        aria-label={isScreenShareEnabled ? "Stop screen share" : "Share screen"}
        onPress={toggleScreenShare}
        className="size-11 rounded-full sm:size-12"
      >
        {isScreenShareEnabled ? (
          <MonitorOffIcon className="size-5" />
        ) : (
          <MonitorUpIcon className="size-5" />
        )}
      </Button>

      <Button
        variant={activeSidebar === "chat" ? "primary" : "secondary"}
        isIconOnly
        aria-label="Toggle meeting chat"
        onPress={() => setActiveSidebar("chat")}
        className="relative size-11 rounded-full sm:size-12"
      >
        <MessageSquareIcon className="size-5" />
        {unreadChatCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-danger text-[10px] font-bold text-white">
            {unreadChatCount > 9 ? "9+" : unreadChatCount}
          </span>
        ) : null}
      </Button>

      <Button
        variant={activeSidebar === "participants" ? "primary" : "secondary"}
        isIconOnly
        aria-label="Toggle participants and host controls"
        onPress={() => setActiveSidebar("participants")}
        className="size-11 rounded-full sm:size-12"
      >
        <UsersIcon className="size-5" />
      </Button>

      <Button
        variant="danger"
        isIconOnly
        aria-label="Leave meeting"
        onPress={onRequestLeave}
        className="size-11 rounded-full sm:size-12"
      >
        <PhoneOffIcon className="size-5" />
      </Button>
    </footer>
  );
}
