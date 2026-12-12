import { Avatar, Button } from "@heroui/react";
import {
  CompassIcon,
  PhoneIcon,
  PhoneIncomingIcon,
  PhoneMissedIcon,
  PhoneOutgoingIcon,
  VideoIcon,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { CardGridSkeleton, EmptyState } from "../components/ui/StateViews";
import { deriveContactsFromConversations, getInitials } from "../hooks/useSelectedConversation";
import { formatMessageTime } from "../lib/utils";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { useChatStore } from "../store/useChatStore";

export default function CallsPage() {
  const navigate = useNavigate();
  const callHistory = useCallStore((state) => state.callHistory);
  const isHistoryLoading = useCallStore((state) => state.isHistoryLoading);
  const fetchCallHistory = useCallStore((state) => state.fetchCallHistory);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const callState = useCallStore((state) => state.callState);
  const authUser = useAuthStore((state) => state.authUser);
  const conversations = useChatStore((state) => state.conversations);
  const isConversationsLoading = useChatStore((state) => state.isConversationsLoading);
  const getConversations = useChatStore((state) => state.getConversations);
  const openDirectConversation = useChatStore((state) => state.openDirectConversation);

  useEffect(() => {
    fetchCallHistory();
    getConversations();
  }, [fetchCallHistory, getConversations]);

  const quickDialContacts = useMemo(
    () => deriveContactsFromConversations(conversations, authUser?._id),
    [conversations, authUser?._id],
  );

  const handleQuickCall = async (user, callType) => {
    const userId = user?._id || user;
    if (!userId) return;
    const conv = await openDirectConversation(userId);
    if (conv?._id) {
      navigate("/");
      const peerObj =
        typeof user === "object" && user
          ? user
          : quickDialContacts.find((u) => String(u._id) === String(userId));
      if (peerObj) {
        initiateCall({
          conversationId: conv._id,
          callType,
          peer: {
            name: peerObj.fullName,
            avatarUrl: peerObj.profilePic,
            initials: getInitials(peerObj.fullName),
          },
        });
      }
    }
  };

  return (
    <AppShell
      title="Calls"
      description="Recent voice and video call history and quick dialing."
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Call History
          </h2>

          {isHistoryLoading ? (
            <CardGridSkeleton count={3} cols="grid-cols-1" />
          ) : callHistory.length === 0 ? (
            <EmptyState
              icon={PhoneIcon}
              title="No calls yet"
              description="Start a voice or video call from any chat or contact."
            />
          ) : (
            <div className="space-y-2.5">
              {callHistory.map((call) => {
                const isCaller = String(call.callerId?._id || call.callerId) === String(authUser?._id);
                const peer = isCaller ? call.calleeId : call.callerId;
                const peerName = peer?.fullName || "Participant";
                const isMissed = call.status === "MISSED" || call.status === "REJECTED";

                return (
                  <div
                    key={call._id}
                    className="ca-glass-card flex items-center justify-between gap-3 p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="size-10 shrink-0">
                        <Avatar.Image alt={peerName} src={peer?.profilePic} />
                        <Avatar.Fallback>{getInitials(peerName)}</Avatar.Fallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {peerName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                          {isMissed ? (
                            <PhoneMissedIcon className="size-3.5 text-[var(--status-live)]" />
                          ) : isCaller ? (
                            <PhoneOutgoingIcon className="size-3.5 text-[var(--status-online)]" />
                          ) : (
                            <PhoneIncomingIcon className="size-3.5 text-[var(--accent-primary)]" />
                          )}
                          <span>{call.callType === "VIDEO" ? "Video call" : "Voice call"}</span>
                          <span>•</span>
                          <span>{call.status}</span>
                          <span>•</span>
                          <span>{formatMessageTime(call.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    {peer?._id ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          isIconOnly
                          isDisabled={callState !== "IDLE"}
                          aria-label={`Audio call ${peerName}`}
                          onPress={() => handleQuickCall(peer, "AUDIO")}
                        >
                          <PhoneIcon className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          isIconOnly
                          isDisabled={callState !== "IDLE"}
                          aria-label={`Video call ${peerName}`}
                          onPress={() => handleQuickCall(peer, "VIDEO")}
                        >
                          <VideoIcon className="size-4" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Quick Dial
          </h2>
          {isConversationsLoading && quickDialContacts.length === 0 ? (
            <CardGridSkeleton count={2} cols="grid-cols-1" />
          ) : quickDialContacts.length === 0 ? (
            <EmptyState
              icon={PhoneIcon}
              title="No contacts to dial"
              description="Start a conversation first to quick-dial your contacts."
              action={
                <Link
                  to="/find-people"
                  className="ca-btn-gradient inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <CompassIcon className="size-3.5" />
                  Discover People
                </Link>
              }
            />
          ) : (
            <div className="ca-glass-card space-y-1.5 p-3">
              {quickDialContacts.slice(0, 8).map((u) => (
                <div
                  key={u._id}
                  className="flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-2 transition-colors duration-150 hover:bg-[var(--bg-surface-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar className="size-8 shrink-0">
                      <Avatar.Image alt={u.fullName} src={u.profilePic} />
                      <Avatar.Fallback className="text-xs">{getInitials(u.fullName)}</Avatar.Fallback>
                    </Avatar>
                    <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {u.fullName}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      isIconOnly
                      isDisabled={callState !== "IDLE"}
                      aria-label={`Voice call ${u.fullName}`}
                      onPress={() => handleQuickCall(u, "AUDIO")}
                    >
                      <PhoneIcon className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      isIconOnly
                      isDisabled={callState !== "IDLE"}
                      aria-label={`Video call ${u.fullName}`}
                      onPress={() => handleQuickCall(u, "VIDEO")}
                    >
                      <VideoIcon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
