import { Button } from "@heroui/react";
import { ForwardIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { useChatStore } from "../../store/useChatStore";
import { useAuthStore } from "../../store/useAuthStore";
import { getConversationDisplay } from "../../hooks/useSelectedConversation";

export function ForwardMessageModal() {
  const forwardingMessage = useChatStore((state) => state.forwardingMessage);
  const setForwardingMessage = useChatStore((state) => state.setForwardingMessage);
  const forwardMessage = useChatStore((state) => state.forwardMessage);
  const conversations = useChatStore((state) => state.conversations);
  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);

  const [selectedIds, setSelectedIds] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!forwardingMessage) return null;

  const toggleSelection = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0) return;
    setIsSubmitting(true);
    try {
      await forwardMessage(
        forwardingMessage.conversationId,
        forwardingMessage.id,
        selectedIds,
      );
      setSelectedIds([]);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Forward message"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <ForwardIcon className="size-4 text-accent" />
            <h2 className="text-base font-semibold">Forward Message</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close forward dialog"
            onPress={() => {
              setSelectedIds([]);
              setForwardingMessage(null);
            }}
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        <p className="mb-3 line-clamp-2 rounded-xl bg-surface px-3 py-2 text-xs text-muted">
          {forwardingMessage.text || "Media attachment"}
        </p>

        <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
          {conversations.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No conversations available.</p>
          ) : (
            conversations.map((conv) => {
              const display = getConversationDisplay(conv, authUser, onlineUsers);
              const isSelected = selectedIds.includes(conv._id);
              return (
                <button
                  key={conv._id}
                  type="button"
                  onClick={() => toggleSelection(conv._id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                    isSelected ? "bg-accent-soft text-accent" : "hover:bg-surface"
                  }`}
                >
                  <span className="truncate font-medium">{display?.name || "Conversation"}</span>
                  <span className="text-xs">{isSelected ? "Selected" : "Select"}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              setSelectedIds([]);
              setForwardingMessage(null);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            isDisabled={selectedIds.length === 0 || isSubmitting}
            onPress={handleConfirm}
          >
            {isSubmitting ? "Forwarding..." : `Forward (${selectedIds.length})`}
          </Button>
        </div>
      </div>
    </div>
  );
}
