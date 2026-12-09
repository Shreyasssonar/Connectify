import { Button } from "@heroui/react";
import { CalendarIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useMeetingStore } from "../../store/useMeetingStore";
import { useChatStore } from "../../store/useChatStore";

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Australia/Sydney",
];

export function ScheduleMeetingModal() {
  const isScheduleModalOpen = useMeetingStore((state) => state.isScheduleModalOpen);
  const setScheduleModalOpen = useMeetingStore((state) => state.setScheduleModalOpen);
  const editingMeeting = useMeetingStore((state) => state.editingMeeting);
  const createScheduledMeeting = useMeetingStore((state) => state.createScheduledMeeting);
  const updateMeeting = useMeetingStore((state) => state.updateMeeting);
  const isSubmitting = useMeetingStore((state) => state.isSubmitting);
  const users = useChatStore((state) => state.users);

  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const timezoneOptions = COMMON_TIMEZONES.includes(localTz)
    ? COMMON_TIMEZONES
    : [localTz, ...COMMON_TIMEZONES];

  const [title, setTitle] = useState(editingMeeting?.title || "");
  const [description, setDescription] = useState(editingMeeting?.description || "");
  const [date, setDate] = useState("");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("11:00");
  const [timezone, setTimezone] = useState(editingMeeting?.timezone || localTz);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [emailsInput, setEmailsInput] = useState("");

  if (!isScheduleModalOpen) return null;

  const toggleUser = (id) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async () => {
    if (!title.trim()) return;
    if (editingMeeting?._id) {
      await updateMeeting(editingMeeting._id, {
        title: title.trim(),
        description: description.trim(),
        ...(date ? { date, startTime, endTime, timezone } : {}),
      });
      return;
    }

    if (!date) return;
    const inviteeEmails = emailsInput
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);

    await createScheduledMeeting({
      title: title.trim(),
      description: description.trim(),
      date,
      startTime,
      endTime,
      timezone,
      inviteeIds: selectedUserIds,
      inviteeEmails,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Schedule meeting"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <CalendarIcon className="size-4.5 text-accent" />
            <h2 className="text-base font-semibold">
              {editingMeeting ? "Edit Meeting" : "Schedule Meeting"}
            </h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close schedule modal"
            onPress={() => setScheduleModalOpen(false)}
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto pr-1 text-sm">
          <input
            type="text"
            placeholder="Meeting title *"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 outline-none focus:border-accent"
          />
          <textarea
            rows={2}
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 outline-none focus:border-accent"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
            />
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
            />
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
            />
          </div>

          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>

          {!editingMeeting ? (
            <>
              <input
                type="text"
                placeholder="Invite external emails (comma-separated)"
                value={emailsInput}
                onChange={(e) => setEmailsInput(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
              />

              {users.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-muted">Invite Connectify Users</p>
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-border bg-surface/50 p-2">
                    {users.map((u) => {
                      const selected = selectedUserIds.includes(u._id);
                      return (
                        <button
                          key={u._id}
                          type="button"
                          onClick={() => toggleUser(u._id)}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs ${
                            selected ? "bg-accent-soft text-accent" : "hover:bg-background"
                          }`}
                        >
                          <span className="truncate">{u.fullName}</span>
                          <span>{selected ? "Invited" : "Invite"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" onPress={() => setScheduleModalOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            isDisabled={!title.trim() || (!editingMeeting && !date) || isSubmitting}
            onPress={handleSubmit}
          >
            {isSubmitting ? "Saving..." : editingMeeting ? "Save Changes" : "Schedule Meeting"}
          </Button>
        </div>
      </div>
    </div>
  );
}
