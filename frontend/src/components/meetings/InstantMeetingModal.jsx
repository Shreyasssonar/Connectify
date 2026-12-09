import { Button } from "@heroui/react";
import { VideoIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useMeetingStore } from "../../store/useMeetingStore";

export function InstantMeetingModal() {
  const isInstantModalOpen = useChatStoreOrMeeting("isInstantModalOpen");
  const setInstantModalOpen = useMeetingStore((state) => state.setInstantModalOpen);
  const createInstantMeeting = useMeetingStore((state) => state.createInstantMeeting);
  const isSubmitting = useMeetingStore((state) => state.isSubmitting);
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  if (!isInstantModalOpen) return null;

  const handleStart = async () => {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const created = await createInstantMeeting({
      title: title.trim() || undefined,
      description: description.trim() || undefined,
      timezone,
    });
    if (created?._id) {
      setTitle("");
      setDescription("");
      navigate(`/meetings/${created._id}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Start instant meeting"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <VideoIcon className="size-4.5 text-accent" />
            <h2 className="text-base font-semibold">Start Instant Meeting</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close instant meeting modal"
            onPress={() => setInstantModalOpen(false)}
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            placeholder="Meeting title (optional)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
          />
          <textarea
            rows={2}
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" onPress={() => setInstantModalOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" isDisabled={isSubmitting} onPress={handleStart}>
            {isSubmitting ? "Starting..." : "Start Meeting"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function useChatStoreOrMeeting(key) {
  return useMeetingStore((state) => state[key]);
}
