import { Button } from "@heroui/react";
import { useAuth, useClerk } from "@clerk/react";
import { UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { AppLogo } from "../components/AppLogo";
import { useGuestMeetingStore } from "../store/useGuestMeetingStore";
import { GuestEntryForm } from "../components/guest/GuestEntryForm";
import { GuestWaitingRoom } from "../components/guest/GuestWaitingRoom";
import { GuestMeetingLobby } from "../components/guest/GuestMeetingLobby";
import { GuestAccessDenied } from "../components/guest/GuestAccessDenied";
import { GuestSessionExpired } from "../components/guest/GuestSessionExpired";
import MeetingRoomPage from "./MeetingRoomPage";
import PageLoader from "../components/PageLoader";

export default function MeetingGuestJoinPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { isSignedIn, isLoaded } = useAuth();
  const clerk = useClerk();

  const invitationPreview = useGuestMeetingStore((state) => state.invitationPreview);
  const guestToken = useGuestMeetingStore((state) => state.guestToken);
  const guest = useGuestMeetingStore((state) => state.guest);
  const meeting = useGuestMeetingStore((state) => state.meeting);
  const participants = useGuestMeetingStore((state) => state.participants);
  const isLoading = useGuestMeetingStore((state) => state.isLoading);
  const isJoining = useGuestMeetingStore((state) => state.isJoining);
  const error = useGuestMeetingStore((state) => state.error);
  const terminalReason = useGuestMeetingStore((state) => state.terminalReason);
  const validateInvitation = useGuestMeetingStore((state) => state.validateInvitation);
  const resumeOrFetchSession = useGuestMeetingStore((state) => state.resumeOrFetchSession);
  const joinAsGuest = useGuestMeetingStore((state) => state.joinAsGuest);
  const leaveMeeting = useGuestMeetingStore((state) => state.leaveMeeting);
  const disconnectGuestSocket = useGuestMeetingStore((state) => state.disconnectGuestSocket);

  const [mode, setMode] = useState("choice"); // choice | guest-form
  const [inMediaRoom, setInMediaRoom] = useState(false);

  useEffect(() => {
    if (!token) return;
    validateInvitation(token);
    resumeOrFetchSession(token);
    return () => {
      disconnectGuestSocket();
    };
  }, [token, validateInvitation, resumeOrFetchSession, disconnectGuestSocket]);

  if (!isLoaded || isLoading) return <PageLoader />;

  const getAuthRedirectUrl = () => {
    const meetingCode = invitationPreview?.meeting?.meetingCode;
    return meetingCode ? `/meetings/join/${meetingCode}` : "/";
  };

  const handleLoginOption = () => {
    const targetUrl = getAuthRedirectUrl();
    if (isSignedIn) {
      navigate(targetUrl);
      return;
    }
    clerk.openSignIn({
      fallbackRedirectUrl: targetUrl,
      forceRedirectUrl: targetUrl,
    });
  };

  const handleRegisterOption = () => {
    const targetUrl = getAuthRedirectUrl();
    if (isSignedIn) {
      navigate(targetUrl);
      return;
    }
    clerk.openSignUp({
      fallbackRedirectUrl: targetUrl,
      forceRedirectUrl: targetUrl,
    });
  };

  if (inMediaRoom && guestToken && (guest?.status === "ADMITTED" || guest?.status === "JOINED")) {
    return (
      <MeetingRoomPage
        isGuest
        guestToken={guestToken}
        guestMeeting={meeting}
        onGuestLeave={() => {
          setInMediaRoom(false);
          leaveMeeting(token);
        }}
      />
    );
  }

  return (
    <div className="ca-aurora-canvas flex min-h-dvh items-center justify-center p-4 text-[var(--ca-text-primary)]">
      <div className="ca-glass-elevated w-full max-w-md rounded-3xl p-7">
        <div className="mb-5 flex justify-center">
          <AppLogo size={42} className="rounded-2xl shadow-md" />
        </div>

        {terminalReason === "EXPIRED" ? (
          <GuestSessionExpired />
        ) : terminalReason ? (
          <GuestAccessDenied reason={terminalReason} />
        ) : guest?.status === "WAITING" ? (
          <GuestWaitingRoom
            meetingTitle={meeting?.title}
            hostName={invitationPreview?.meeting?.hostName}
            displayName={guest.displayName}
            onLeave={() => leaveMeeting(token)}
          />
        ) : guest?.status === "ADMITTED" || guest?.status === "JOINED" ? (
          <GuestMeetingLobby
            meeting={meeting}
            guest={guest}
            participants={participants}
            onEnterMediaRoom={() => setInMediaRoom(true)}
            onLeave={() => leaveMeeting(token)}
          />
        ) : error ? (
          <div className="space-y-3 text-center">
            <UsersIcon className="mx-auto size-10 text-[var(--ca-text-muted)]" />
            <h1 className="text-lg font-bold">Invitation Unavailable</h1>
            <p className="text-sm text-[var(--ca-text-secondary)]">{error}</p>
          </div>
        ) : invitationPreview?.meeting ? (
          <div className="space-y-4 text-center">
            <div>
              <h1 className="text-xl font-bold">{invitationPreview.meeting.title}</h1>
              <p className="mt-1 text-xs text-[var(--ca-text-secondary)]">
                Hosted by {invitationPreview.meeting.hostName}
              </p>
              {invitationPreview.meeting.description ? (
                <p className="mt-2 text-sm text-[var(--ca-text-secondary)]">
                  {invitationPreview.meeting.description}
                </p>
              ) : null}
            </div>

            {mode === "choice" ? (
              <div className="space-y-2.5 pt-2">
                <p className="pb-1 text-sm text-[var(--ca-text-secondary)]">
                  Welcome! How would you like to join?
                </p>
                <Button variant="secondary" fullWidth onPress={handleLoginOption}>
                  Continue with Login
                </Button>
                <Button variant="secondary" fullWidth onPress={handleRegisterOption}>
                  Create an Account
                </Button>
                <Button
                  variant="primary"
                  fullWidth
                  className="ca-btn-gradient rounded-xl font-semibold"
                  onPress={() => setMode("guest-form")}
                >
                  Join as Guest
                </Button>
              </div>
            ) : (
              <div className="space-y-3 pt-2">
                <GuestEntryForm
                  isJoining={isJoining}
                  onSubmit={(form) => joinAsGuest(token, form)}
                />
                <Button variant="ghost" size="sm" fullWidth onPress={() => setMode("choice")}>
                  Back
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
