import { Button } from "@heroui/react";
import { HistoryIcon, XIcon } from "lucide-react";
import { useEffect } from "react";
import { useCallStore } from "../../store/useCallStore";
import { useAuthStore } from "../../store/useAuthStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { CallHistoryItem } from "./CallHistoryItem";

export function CallHistory() {
  const isHistoryOpen = useCallStore((state) => state.isHistoryOpen);
  const setHistoryOpen = useCallStore((state) => state.setHistoryOpen);
  const callHistory = useCallStore((state) => state.callHistory);
  const isHistoryLoading = useCallStore((state) => state.isHistoryLoading);
  const fetchCallHistory = useCallStore((state) => state.fetchCallHistory);
  const authUser = useAuthStore((state) => state.authUser);
  const { activeConversationId } = useSelectedConversation();

  useEffect(() => {
    if (isHistoryOpen) {
      fetchCallHistory(activeConversationId || "");
    }
  }, [isHistoryOpen, activeConversationId, fetchCallHistory]);

  if (!isHistoryOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Call history"
    >
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <HistoryIcon className="size-4 text-accent" />
            <h2 className="text-base font-semibold">Call History</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close call history"
            onPress={() => setHistoryOpen(false)}
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-2 overflow-y-auto">
          {isHistoryLoading ? (
            <p className="py-6 text-center text-sm text-muted">Loading call history...</p>
          ) : callHistory.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">No calls recorded yet.</p>
          ) : (
            callHistory.map((call) => (
              <CallHistoryItem key={call.callId} call={call} currentUserId={authUser?._id} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}
