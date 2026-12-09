import { Button } from "@heroui/react";
import { VideoIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useMeetingStore } from "../store/useMeetingStore";
import { MeetingStatusBadge } from "../components/meetings/MeetingStatusBadge";
import PageLoader from "../components/PageLoader";

export default function MeetingJoinPage() {
  const { meetingCode } = useParams();
  const navigate = useNavigate();
  const validateMeetingByCode = useMeetingStore((state) => state.validateMeetingByCode);
  const joinMeeting = useMeetingStore((state) => state.joinMeeting);

  const [loading, setLoading] = useState(true);
  const [meeting, setMeeting] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function check() {
      setLoading(true);
      setError("");
      try {
        const res = await validateMeetingByCode(meetingCode);
        if (!cancelled) setMeeting(res.meeting);
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || "Unable to join this meeting.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (meetingCode) check();
    return () => {
      cancelled = true;
    };
  }, [meetingCode, validateMeetingByCode]);

  if (loading) return <PageLoader />;

  const handleJoinNow = async () => {
    if (!meeting?._id) return;
    const joined = await joinMeeting(meeting._id);
    if (joined) navigate(`/meetings/${meeting._id}`);
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-xl">
        <VideoIcon className="mx-auto mb-3 size-10 text-accent" />
        {error ? (
          <>
            <h1 className="text-lg font-bold">Cannot Join Meeting</h1>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <Button className="mt-5" variant="primary" onPress={() => navigate("/meetings")}>
              Go to Meetings
            </Button>
          </>
        ) : meeting ? (
          <>
            <div className="mb-2 flex justify-center">
              <MeetingStatusBadge status={meeting.status} />
            </div>
            <h1 className="text-xl font-bold">{meeting.title}</h1>
            <p className="mt-1 text-xs text-muted">Hosted by {meeting.host?.fullName || "Host"}</p>
            {meeting.description ? (
              <p className="mt-2 text-sm text-muted">{meeting.description}</p>
            ) : null}

            <div className="mt-6 flex gap-2">
              <Button variant="ghost" fullWidth onPress={() => navigate("/meetings")}>
                Back
              </Button>
              <Button variant="primary" fullWidth onPress={handleJoinNow}>
                Join Meeting
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
