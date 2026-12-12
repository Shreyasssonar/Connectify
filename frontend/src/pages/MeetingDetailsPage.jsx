import { Button } from "@heroui/react";
import { ArrowLeftIcon, CopyIcon, UserPlusIcon, VideoIcon } from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Link, useNavigate, useParams } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { useMeetingStore } from "../store/useMeetingStore";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { MeetingStatusBadge } from "../components/meetings/MeetingStatusBadge";
import { MeetingParticipants } from "../components/meetings/MeetingParticipants";
import { MeetingInvitationModal } from "../components/meetings/MeetingInvitationModal";
import { ScheduleMeetingModal } from "../components/meetings/ScheduleMeetingModal";
import { GuestAdmissionControls } from "../components/guest/GuestAdmissionControls";
import { GuestInvitationSettings } from "../components/guest/GuestInvitationSettings";
import PageLoader from "../components/PageLoader";

export default function MeetingDetailsPage() {
  const { meetingId } = useParams();
  const navigate = useNavigate();
  const activeMeeting = useMeetingStore((state) => state.activeMeeting);
  const isMeetingsLoading = useMeetingStore((state) => state.isMeetingsLoading);
  const fetchMeetingById = useMeetingStore((state) => state.fetchMeetingById);
  const joinMeeting = useMeetingStore((state) => state.joinMeeting);
  const leaveMeeting = useMeetingStore((state) => state.leaveMeeting);
  const endMeeting = useMeetingStore((state) => state.endMeeting);
  const cancelMeeting = useMeetingStore((state) => state.cancelMeeting);
  const updateParticipantRole = useMeetingStore((state) => state.updateParticipantRole);
  const removeParticipant = useMeetingStore((state) => state.removeParticipant);
  const setScheduleModalOpen = useMeetingStore((state) => state.setScheduleModalOpen);

  const authUser = useAuthStore((state) => state.authUser);
  const getUsers = useChatStore((state) => state.getUsers);

  const [inviteOpen, setInviteOpen] = useState(false);

  useEffect(() => {
    fetchMeetingById(meetingId);
    getUsers();
  }, [meetingId, fetchMeetingById, getUsers]);

  if (isMeetingsLoading && !activeMeeting) return <PageLoader />;
  if (!activeMeeting) {
    return (
      <AppShell title="Meeting Details">
        <div className="ca-glass-card flex flex-col items-center justify-center p-10 text-center">
          <p className="text-sm text-[var(--ca-text-secondary)]">
            Meeting not found or access denied.
          </p>
          <Link
            to="/meetings"
            className="mt-3 text-sm font-semibold text-[var(--ca-accent-cyan)] hover:underline"
          >
            Back to Meetings
          </Link>
        </div>
      </AppShell>
    );
  }

  const isHost = activeMeeting.myRole === "HOST";
  const canInvite =
    isHost ||
    (activeMeeting.myRole === "CO_HOST" && activeMeeting.settings?.allowCoHostsToInvite !== false);
  const canEdit =
    isHost ||
    (activeMeeting.myRole === "CO_HOST" && activeMeeting.settings?.allowCoHostsToEdit !== false);
  const isInactive = ["ENDED", "CANCELLED", "EXPIRED"].includes(activeMeeting.status);

  const shareUrl = `${window.location.origin}/meetings/join/${activeMeeting.meetingCode}`;

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(shareUrl);
    toast.success("Meeting link copied");
  };

  return (
    <AppShell
      title={activeMeeting.title}
      description="Meeting room details, participants, and guest access controls."
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/meetings"
            className="ca-glass-card inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold hover:bg-[var(--ca-glass-hover)]"
          >
            <ArrowLeftIcon className="size-3.5" /> All Meetings
          </Link>
          <MeetingStatusBadge status={activeMeeting.status} />
        </div>

        <div className="ca-glass-card space-y-4 p-6">
          <h2 className="text-xl font-bold text-[var(--ca-text-primary)]">{activeMeeting.title}</h2>
          {activeMeeting.description ? (
            <p className="text-sm text-[var(--ca-text-secondary)]">{activeMeeting.description}</p>
          ) : null}

          <div className="grid grid-cols-1 gap-2.5 text-xs text-[var(--ca-text-secondary)] sm:grid-cols-2">
            <div>
              <span className="font-semibold text-[var(--ca-text-primary)]">Meeting Code:</span>{" "}
              <code className="rounded-md bg-[var(--ca-bg-deep)] px-2 py-0.5 text-[var(--ca-accent-cyan)]">
                {activeMeeting.meetingCode}
              </code>
            </div>
            <div>
              <span className="font-semibold text-[var(--ca-text-primary)]">Timezone:</span>{" "}
              {activeMeeting.timezone}
            </div>
            {activeMeeting.scheduledStartAt ? (
              <div>
                <span className="font-semibold text-[var(--ca-text-primary)]">
                  Scheduled Start:
                </span>{" "}
                {new Date(activeMeeting.scheduledStartAt).toLocaleString()}
              </div>
            ) : null}
            <div>
              <span className="font-semibold text-[var(--ca-text-primary)]">Host:</span>{" "}
              {activeMeeting.host?.fullName}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[var(--ca-glass-border)] pt-4">
            <Button variant="ghost" size="sm" onPress={handleCopyLink}>
              <CopyIcon className="size-3.5" /> Copy Link
            </Button>

            {!isInactive ? (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  className="ca-btn-gradient rounded-xl text-xs font-semibold"
                  onPress={() => navigate(`/meetings/${activeMeeting._id}/room`)}
                >
                  <VideoIcon className="size-3.5" /> Enter Media Room
                </Button>
                {activeMeeting.myStatus === "JOINED" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onPress={() => leaveMeeting(activeMeeting._id)}
                  >
                    Leave Meeting
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    onPress={() => joinMeeting(activeMeeting._id)}
                  >
                    Join Meeting
                  </Button>
                )}

                {canInvite ? (
                  <Button variant="secondary" size="sm" onPress={() => setInviteOpen(true)}>
                    <UserPlusIcon className="size-3.5" /> Invite
                  </Button>
                ) : null}

                {canEdit ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() => setScheduleModalOpen(true, activeMeeting)}
                  >
                    Edit
                  </Button>
                ) : null}

                {isHost ? (
                  <>
                    <Button
                      variant="danger"
                      size="sm"
                      onPress={() => {
                        if (window.confirm("End this meeting for all participants?")) {
                          endMeeting(activeMeeting._id);
                        }
                      }}
                    >
                      End Meeting
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() => {
                        if (window.confirm("Cancel this meeting?")) {
                          cancelMeeting(activeMeeting._id);
                        }
                      }}
                    >
                      <span className="text-[var(--ca-danger)]">Cancel</span>
                    </Button>
                  </>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <div className="ca-glass-card space-y-3 p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
            Participants & Attendance ({activeMeeting.participantCount || 0})
          </h3>
          <MeetingParticipants
            participants={activeMeeting.participants}
            myRole={activeMeeting.myRole}
            currentUserId={authUser?._id}
            onPromote={(uid) => updateParticipantRole(activeMeeting._id, uid, "CO_HOST")}
            onDemote={(uid) => updateParticipantRole(activeMeeting._id, uid, "PARTICIPANT")}
            onRemove={(uid) => removeParticipant(activeMeeting._id, uid)}
          />
        </div>

        {(isHost || activeMeeting.myRole === "CO_HOST") && !isInactive ? (
          <div className="space-y-4">
            <GuestInvitationSettings
              meeting={activeMeeting}
              onUpdated={() => fetchMeetingById(meetingId)}
            />
            <GuestAdmissionControls meetingId={activeMeeting._id} />
          </div>
        ) : null}
      </div>

      <MeetingInvitationModal
        meeting={activeMeeting}
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
      />
      <ScheduleMeetingModal />
    </AppShell>
  );
}
