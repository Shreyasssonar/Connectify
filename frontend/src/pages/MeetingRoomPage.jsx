import "@livekit/components-styles";
import { LiveKitRoom, useConnectionState, useParticipants } from "@livekit/components-react";
import { Button } from "@heroui/react";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import toast from "react-hot-toast";
import { useAuthStore } from "../store/useAuthStore";
import { useGuestMeetingStore } from "../store/useGuestMeetingStore";
import { useLiveKitMeetingStore } from "../store/useLiveKitMeetingStore";
import { useMeetingStore } from "../store/useMeetingStore";
import { MeetingRoomHeader } from "../components/livekit/MeetingRoomHeader";
import { MeetingVideoGrid } from "../components/livekit/MeetingVideoGrid";
import { MeetingMediaControls } from "../components/livekit/MeetingMediaControls";
import { MeetingAudioRenderer } from "../components/livekit/MeetingAudioRenderer";
import { MeetingLeaveConfirmation } from "../components/livekit/MeetingLeaveConfirmation";
import { MeetingChatPanel } from "../components/livekit/MeetingChatPanel";
import { MeetingHostSidebar } from "../components/livekit/MeetingHostSidebar";
import PageLoader from "../components/PageLoader";

function MeetingRoomInner({
  title,
  status,
  permissions,
  isGuest,
  meetingId,
  guestToken,
  currentSenderId,
  isModerator,
  isHost,
  onRequestLeave,
  onMeetingEnded,
}) {
  const connectionState = useConnectionState();
  const participants = useParticipants();
  const isLocked = useLiveKitMeetingStore((state) => state.isLocked);

  return (
    <div className="relative flex h-dvh w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <MeetingRoomHeader
        title={title}
        status={status}
        isLocked={isLocked}
        connectionState={connectionState}
        participantCount={participants.length}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          <MeetingVideoGrid />
          <MeetingMediaControls
            permissions={permissions}
            isGuest={isGuest}
            meetingId={meetingId}
            guestToken={guestToken}
            onRequestLeave={onRequestLeave}
          />
        </div>
        <MeetingChatPanel
          isGuest={isGuest}
          meetingId={meetingId}
          guestToken={guestToken}
          currentSenderId={currentSenderId}
          canChat={permissions.canChat !== false}
          isModerator={isModerator}
        />
        <MeetingHostSidebar
          meetingId={meetingId}
          isModerator={isModerator}
          isHost={isHost}
          onMeetingEnded={onMeetingEnded}
        />
      </div>

      <MeetingAudioRenderer />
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

  const authUser = useAuthStore((state) => state.authUser);
  const authSocket = useAuthStore((state) => state.socket);
  const guestSocket = useGuestMeetingStore((state) => state.socket);
  const guestProfile = useGuestMeetingStore((state) => state.guest);

  const livekitToken = useLiveKitMeetingStore((state) => state.livekitToken);
  const livekitUrl = useLiveKitMeetingStore((state) => state.livekitUrl);
  const permissions = useLiveKitMeetingStore((state) => state.permissions);
  const isFetchingToken = useLiveKitMeetingStore((state) => state.isFetchingToken);
  const tokenError = useLiveKitMeetingStore((state) => state.tokenError);
  const isLeaveConfirmOpen = useLiveKitMeetingStore((state) => state.isLeaveConfirmOpen);
  const setLeaveConfirmOpen = useLiveKitMeetingStore((state) => state.setLeaveConfirmOpen);
  const fetchUserLiveKitToken = useLiveKitMeetingStore((state) => state.fetchUserLiveKitToken);
  const fetchGuestLiveKitToken = useLiveKitMeetingStore((state) => state.fetchGuestLiveKitToken);
  const subscribeToRoomEvents = useLiveKitMeetingStore((state) => state.subscribeToRoomEvents);
  const unsubscribeFromRoomEvents = useLiveKitMeetingStore(
    (state) => state.unsubscribeFromRoomEvents,
  );
  const resetLiveKitSession = useLiveKitMeetingStore((state) => state.resetLiveKitSession);

  const activeMeeting = useMeetingStore((state) => state.activeMeeting);
  const fetchMeetingById = useMeetingStore((state) => state.fetchMeetingById);
  const leaveMeeting = useMeetingStore((state) => state.leaveMeeting);

  const meetingId = isGuest ? guestMeeting?._id : paramMeetingId;
  const meeting = isGuest ? guestMeeting : activeMeeting;
  const activeSocket = isGuest ? guestSocket : authSocket;
  const isHost = !isGuest && activeMeeting?.myRole === "HOST";
  const isModerator =
    !isGuest && (activeMeeting?.myRole === "HOST" || activeMeeting?.myRole === "CO_HOST");
  const currentSenderId = isGuest ? guestProfile?.guestId : authUser?._id;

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

  useEffect(() => {
    if (!activeSocket || !meetingId) return;
    subscribeToRoomEvents(activeSocket, {
      meetingId,
      onForceDisconnect: (reason) => {
        toast.error(reason || "Meeting ended");
        resetLiveKitSession();
        if (isGuest) onGuestLeave?.();
        else navigate(`/meetings/${meetingId}`);
      },
    });
    return () => unsubscribeFromRoomEvents(activeSocket);
  }, [
    activeSocket,
    meetingId,
    isGuest,
    onGuestLeave,
    navigate,
    subscribeToRoomEvents,
    unsubscribeFromRoomEvents,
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
          isGuest={isGuest}
          meetingId={meetingId}
          guestToken={guestToken}
          currentSenderId={currentSenderId}
          isModerator={isModerator}
          isHost={isHost}
          onRequestLeave={() => setLeaveConfirmOpen(true)}
          onMeetingEnded={() => {
            resetLiveKitSession();
            navigate(`/meetings/${meetingId}`);
          }}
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
