import "@livekit/components-styles";
import { LiveKitRoom, useConnectionState, useParticipants } from "@livekit/components-react";
import { Button } from "@heroui/react";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import toast from "react-hot-toast";
import { useLiveKitMeetingStore } from "../store/useLiveKitMeetingStore";
import { useMeetingStore } from "../store/useMeetingStore";
import { MeetingRoomHeader } from "../components/livekit/MeetingRoomHeader";
import { MeetingVideoGrid } from "../components/livekit/MeetingVideoGrid";
import { MeetingMediaControls } from "../components/livekit/MeetingMediaControls";
import { MeetingAudioRenderer } from "../components/livekit/MeetingAudioRenderer";
import { MeetingLeaveConfirmation } from "../components/livekit/MeetingLeaveConfirmation";
import PageLoader from "../components/PageLoader";

function MeetingRoomInner({ title, status, permissions, onRequestLeave }) {
  const connectionState = useConnectionState();
  const participants = useParticipants();

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-zinc-950">
      <MeetingRoomHeader
        title={title}
        status={status}
        connectionState={connectionState}
        participantCount={participants.length}
      />
      <MeetingVideoGrid />
      <MeetingAudioRenderer />
      <MeetingMediaControls permissions={permissions} onRequestLeave={onRequestLeave} />
    </div>
  );
}

export default function MeetingRoomPage({
  isGuest = false,
  guestToken = "",
  guestMeeting = null,
  onGuestLeave = null,
}) {
  const { meetingId: paramMeetingId } = useParams();
  const navigate = useNavigate();

  const livekitToken = useLiveKitMeetingStore((state) => state.livekitToken);
  const livekitUrl = useLiveKitMeetingStore((state) => state.livekitUrl);
  const permissions = useLiveKitMeetingStore((state) => state.permissions);
  const isFetchingToken = useLiveKitMeetingStore((state) => state.isFetchingToken);
  const tokenError = useLiveKitMeetingStore((state) => state.tokenError);
  const isLeaveConfirmOpen = useLiveKitMeetingStore((state) => state.isLeaveConfirmOpen);
  const setLeaveConfirmOpen = useLiveKitMeetingStore((state) => state.setLeaveConfirmOpen);
  const fetchUserLiveKitToken = useLiveKitMeetingStore((state) => state.fetchUserLiveKitToken);
  const fetchGuestLiveKitToken = useLiveKitMeetingStore((state) => state.fetchGuestLiveKitToken);
  const resetLiveKitSession = useLiveKitMeetingStore((state) => state.resetLiveKitSession);

  const activeMeeting = useMeetingStore((state) => state.activeMeeting);
  const fetchMeetingById = useMeetingStore((state) => state.fetchMeetingById);
  const leaveMeeting = useMeetingStore((state) => state.leaveMeeting);

  const meetingId = isGuest ? guestMeeting?._id : paramMeetingId;
  const meeting = isGuest ? guestMeeting : activeMeeting;

  useEffect(() => {
    let refreshTimer = null;

    async function init() {
      if (isGuest) {
        await fetchGuestLiveKitToken(guestToken);
      } else if (meetingId) {
        await fetchMeetingById(meetingId);
        await fetchUserLiveKitToken(meetingId);
      }
    }

    init();

    // Refresh short-lived 15m LiveKit token at 12 minutes after revalidating authorization
    refreshTimer = setInterval(() => {
      if (isGuest && guestToken) {
        fetchGuestLiveKitToken(guestToken);
      } else if (meetingId) {
        fetchUserLiveKitToken(meetingId);
      }
    }, 12 * 60 * 1000);

    return () => {
      clearInterval(refreshTimer);
      resetLiveKitSession();
    };
  }, [
    isGuest,
    guestToken,
    meetingId,
    fetchGuestLiveKitToken,
    fetchUserLiveKitToken,
    fetchMeetingById,
    resetLiveKitSession,
  ]);

  const handleConfirmLeave = async () => {
    setLeaveConfirmOpen(false);
    resetLiveKitSession();
    if (isGuest) {
      onGuestLeave?.();
    } else {
      await leaveMeeting(meetingId);
      navigate(`/meetings/${meetingId}`);
    }
  };

  if (isFetchingToken && !livekitToken) {
    return <PageLoader />;
  }

  if (tokenError || !livekitToken || !livekitUrl) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-background p-4 text-center text-foreground">
        <h1 className="text-lg font-bold">Unable to Join Media Room</h1>
        <p className="mt-1 max-w-md text-sm text-muted">
          {tokenError || "LiveKit server URL or access token is unavailable."}
        </p>
        <Button
          className="mt-5"
          variant="primary"
          onPress={() => (isGuest ? onGuestLeave?.() : navigate(`/meetings/${meetingId}`))}
        >
          Back
        </Button>
      </div>
    );
  }

  return (
    <>
      <LiveKitRoom
        serverUrl={livekitUrl}
        token={livekitToken}
        connect={Boolean(livekitToken && livekitUrl)}
        audio={permissions.canUseMicrophone}
        video={permissions.canUseCamera}
        onDisconnected={() => {
          toast("Disconnected from meeting room");
        }}
        onError={(err) => {
          toast.error(err?.message || "Media connection error");
        }}
      >
        <MeetingRoomInner
          title={meeting?.title || "Connectify Meeting"}
          status={meeting?.status || "LIVE"}
          permissions={permissions}
          onRequestLeave={() => setLeaveConfirmOpen(true)}
        />
      </LiveKitRoom>

      <MeetingLeaveConfirmation
        isOpen={isLeaveConfirmOpen}
        onCancel={() => setLeaveConfirmOpen(false)}
        onConfirm={handleConfirmLeave}
      />
    </>
  );
}
