import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { CheckIcon, ShieldBanIcon, UserXIcon, XIcon } from "lucide-react";
import { axiosInstance } from "../../lib/axios";
import { useAuthStore } from "../../store/useAuthStore";

export function GuestAdmissionControls({ meetingId }) {
  const [guests, setGuests] = useState([]);
  const [loading, setLoading] = useState(false);
  const socket = useAuthStore((state) => state.socket);

  const loadGuests = async () => {
    try {
      const res = await axiosInstance.get(`/meetings/${meetingId}/guests`);
      setGuests(res.data?.guests || []);
    } catch {
      // Ignore if unauthorized
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!meetingId) return;
    let cancelled = false;
    axiosInstance
      .get(`/meetings/${meetingId}/guests`)
      .then((res) => {
        if (!cancelled) setGuests(res.data?.guests || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [meetingId]);

  useEffect(() => {
    if (!socket || !meetingId) return;
    const refresh = (payload) => {
      if (!payload?.meetingId || String(payload.meetingId) === String(meetingId)) {
        loadGuests();
      }
    };
    const events = [
      "guest:waiting",
      "guest:admitted",
      "guest:denied",
      "guest:removed",
      "guest:blocked",
      "guest:participant-joined",
      "guest:participant-left",
    ];
    events.forEach((ev) => socket.on(ev, refresh));
    return () => {
      events.forEach((ev) => socket.off(ev, refresh));
    };
  }, [socket, meetingId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAction = async (guestId, action) => {
    if (action === "block" && !window.confirm("Block this guest from rejoining?")) return;
    try {
      await axiosInstance.post(`/meetings/${meetingId}/guests/${guestId}/${action}`);
      toast.success(`Guest ${action}ed`);
      loadGuests();
    } catch (error) {
      toast.error(error.response?.data?.message || `Failed to ${action} guest`);
    }
  };

  const waiting = guests.filter((g) => g.status === "WAITING");
  const active = guests.filter((g) => g.status === "ADMITTED" || g.status === "JOINED");

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface/60 p-4 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold uppercase tracking-wide text-muted">
          Guests ({guests.length})
        </h3>
        {loading ? <span className="text-muted">Refreshing...</span> : null}
      </div>

      {waiting.length > 0 ? (
        <div className="space-y-1.5">
          <p className="font-semibold text-amber-500">Waiting Room ({waiting.length})</p>
          {waiting.map((g) => (
            <div
              key={g.guestId}
              className="flex items-center justify-between gap-2 rounded-xl bg-background px-3 py-2"
            >
              <span className="truncate font-medium">{g.displayName}</span>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => handleAction(g.guestId, "admit")}
                  className="inline-flex items-center gap-1 rounded-lg bg-success/15 px-2 py-1 text-success"
                >
                  <CheckIcon className="size-3.5" /> Admit
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(g.guestId, "deny")}
                  className="inline-flex items-center gap-1 rounded-lg bg-danger/15 px-2 py-1 text-danger"
                >
                  <XIcon className="size-3.5" /> Deny
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {active.length > 0 ? (
        <div className="space-y-1.5">
          <p className="font-semibold text-muted">Admitted / Joined ({active.length})</p>
          {active.map((g) => (
            <div
              key={g.guestId}
              className="flex items-center justify-between gap-2 rounded-xl bg-background px-3 py-2"
            >
              <span className="truncate font-medium">
                {g.displayName} <span className="text-[10px] text-muted">({g.status})</span>
              </span>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => handleAction(g.guestId, "remove")}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-danger hover:bg-surface"
                  title="Remove guest"
                >
                  <UserXIcon className="size-3.5" /> Remove
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(g.guestId, "block")}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-danger hover:bg-surface"
                  title="Block guest"
                >
                  <ShieldBanIcon className="size-3.5" /> Block
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : waiting.length === 0 ? (
        <p className="text-muted">No guests have joined or requested entry yet.</p>
      ) : null}
    </div>
  );
}
