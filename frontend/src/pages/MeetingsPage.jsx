import { Button } from "@heroui/react";
import { ArrowLeftIcon, CalendarPlusIcon, VideoIcon } from "lucide-react";
import { useEffect } from "react";
import { Link, useNavigate } from "react-router";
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
    <div className="min-h-dvh bg-background p-4 text-foreground sm:p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface"
            >
              <ArrowLeftIcon className="size-3.5" /> Chats
            </Link>
            <h1 className="text-xl font-bold">Meetings</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onPress={() => setInstantModalOpen(true)}>
              <VideoIcon className="size-4" /> Start Instant Meeting
            </Button>
            <Button variant="secondary" size="sm" onPress={() => setScheduleModalOpen(true)}>
              <CalendarPlusIcon className="size-4" /> Schedule Meeting
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => fetchMeetings(f.id, 1)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeFilter === f.id
                  ? "bg-accent text-accent-foreground"
                  : "bg-surface text-muted hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {isMeetingsLoading ? (
          <p className="py-12 text-center text-sm text-muted">Loading meetings...</p>
        ) : meetings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-10 text-center">
            <p className="text-sm font-medium">No meetings found for this filter.</p>
            <p className="mt-1 text-xs text-muted">
              Start an instant meeting or schedule one for later.
            </p>
          </div>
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
    </div>
  );
}
