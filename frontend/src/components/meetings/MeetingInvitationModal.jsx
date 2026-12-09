import { Button } from "@heroui/react";
import { UserPlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useChatStore } from "../../store/useChatStore";
import { useMeetingStore } from "../../store/useMeetingStore";

export function MeetingInvitationModal({ meeting, isOpen, onClose }) {
  const users = useChatStore((state) => state.users);
  const inviteParticipants = useMeetingStore((state) => state.inviteParticipants);

  const [selectedIds, setSelectedIds] = useState([]);
  const [emailsInput, setEmailsInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen || !meeting) return null;

  const existingIds = new Set((meeting.participants || []).map((p) => String(p.userId)));
  const invitableUsers = users.filter((u) => !existingIds.has(String(u._id)));

  const toggleUser = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleInvite = async () => {
    const emails = emailsInput
      .split(",")
      .map((e) => e.trim())
      .filter(Boolean);
    if (selectedIds.length === 0 && emails.length === 0) return;

    setIsSubmitting(true);
    try {
      await inviteParticipants(meeting._id, { userIds: selectedIds, emails });
      setSelectedIds([]);
      setEmailsInput("");
      onClose?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Invite participants"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <UserPlusIcon className="size-4 text-accent" />
            <h2 className="text-base font-semibold">Invite to Meeting</h2>
          </div>
          <Button variant="ghost" size="sm" isIconOnly onPress={onClose}>
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="space-y-3">
          <input
            type="text"
            placeholder="External emails (comma-separated)"
            value={emailsInput}
            onChange={(e) => setEmailsInput(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-accent"
          />

          <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-border bg-surface/50 p-2">
            {invitableUsers.length === 0 ? (
              <p className="py-3 text-center text-xs text-muted">No additional users to invite.</p>
            ) : (
              invitableUsers.map((u) => {
                const selected = selectedIds.includes(u._id);
                return (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => toggleUser(u._id)}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs ${
                      selected ? "bg-accent-soft text-accent" : "hover:bg-background"
                    }`}
                  >
                    <span className="truncate">{u.fullName}</span>
                    <span>{selected ? "Selected" : "Select"}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            isDisabled={(selectedIds.length === 0 && !emailsInput.trim()) || isSubmitting}
            onPress={handleInvite}
          >
            {isSubmitting ? "Sending..." : "Send Invitations"}
          </Button>
        </div>
      </div>
    </div>
  );
}
