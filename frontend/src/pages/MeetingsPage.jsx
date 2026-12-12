import { Button } from "@heroui/react";
import { CalendarPlusIcon, VideoIcon } from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { CardGridSkeleton, EmptyState } from "../components/ui/StateViews";
import { useMeetingStore } from "../store/useMeetingStore";
import { useChatStore } from "../store/useChatStore";
import { MeetingCard } from "../components/meetings/MeetingCard";
import { InstantMeetingModal } from "../components/meetings/InstantMeetingModal";
import { ScheduleMeetingModal } from "../components/meetings/ScheduleMeetingModal";

const FILTERS = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
  { id: "cancelled", label: "Cancelled" },
  { id: "hosted", label: "Hosted by me" },
  { id: "invited", label: "Invited to me" },
];

export default function MeetingsPage() {
  const navigate = useNavigate();
  const meetings = useMeetingStore((state) => state.meetings);
  const activeFilter = useMeetingStore((state) => state.activeFilter);
  const pagination = useMeetingStore((state) => state.pagination);
  const isMeetingsLoading = useMeetingStore((state) => state.isMeetingsLoading);
  const fetchMeetings = useMeetingStore((state) => state.fetchMeetings);
  const setInstantModalOpen = useMeetingStore((state) => state.setInstantModalOpen);
  const setScheduleModalOpen = useMeetingStore((state) => state.setScheduleModalOpen);
  const joinMeeting = useMeetingStore((state) => state.joinMeeting);
  const cancelMeeting = useMeetingStore((state) => state.cancelMeeting);
  const acceptInvitation = useMeetingStore((state) => state.acceptInvitation);
  const declineInvitation = useMeetingStore((state) => state.declineInvitation);
  const getUsers = useChatStore((state) => state.getUsers);

  useEffect(() => {
    fetchMeetings("upcoming", 1);
    getUsers();
  }, [fetchMeetings, getUsers]);

  const handleJoin = async (meetingId) => {
    const joined = await joinMeeting(meetingId);
    if (joined) navigate(`/meetings/${meetingId}`);
  };

  return (
    <AppShell
      title="Meetings"
      description="Start instant video rooms, schedule meetings, and manage invitations."
      headerActions={
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            className="ca-btn-gradient rounded-xl text-xs font-semibold"
            onPress={() => setInstantModalOpen(true)}
          >
            <VideoIcon className="size-3.5" />
            <span className="hidden sm:inline">Start Instant</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-glass-bg)] text-xs font-semibold"
            onPress={() => setScheduleModalOpen(true)}
          >
            <CalendarPlusIcon className="size-3.5" />
            <span className="hidden sm:inline">Schedule</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="ca-glass-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => fetchMeetings(f.id, 1)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  activeFilter === f.id
                    ? "ca-btn-gradient text-white"
                    : "border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 sm:hidden">
            <Button
              variant="primary"
              size="sm"
              className="ca-btn-gradient rounded-xl text-xs"
              onPress={() => setInstantModalOpen(true)}
            >
              <VideoIcon className="size-3.5" /> Instant
            </Button>
            <Button variant="secondary" size="sm" onPress={() => setScheduleModalOpen(true)}>
              <CalendarPlusIcon className="size-3.5" /> Schedule
            </Button>
          </div>
        </div>

        {isMeetingsLoading ? (
          <CardGridSkeleton count={4} cols="md:grid-cols-2" />
        ) : meetings.length === 0 ? (
          <EmptyState
            icon={VideoIcon}
            title="No meetings found for this filter"
            description="Start an instant meeting or schedule one for later."
            action={
              <Button
                variant="primary"
                size="sm"
                className="ca-btn-gradient rounded-[8px] text-xs font-semibold"
                onPress={() => setScheduleModalOpen(true)}
              >
                <CalendarPlusIcon className="size-3.5" />
                Schedule Meeting
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {meetings.map((meeting) => (
              <MeetingCard
                key={meeting._id}
                meeting={meeting}
                onJoin={handleJoin}
                onEdit={(m) => setScheduleModalOpen(true, m)}
                onCancel={cancelMeeting}
                onAccept={acceptInvitation}
                onDecline={declineInvitation}
              />
            ))}
          </div>
        )}

        {pagination.hasMore ? (
          <div className="flex justify-center pt-2">
            <Button
              variant="ghost"
              size="sm"
              onPress={() => fetchMeetings(activeFilter, pagination.page + 1)}
            >
              Load more
            </Button>
          </div>
        ) : null}
      </div>

      <InstantMeetingModal />
      <ScheduleMeetingModal />
    </AppShell>
  );
}
