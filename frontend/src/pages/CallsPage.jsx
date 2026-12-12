import { Avatar, Button } from "@heroui/react";
import { PhoneIcon, PhoneIncomingIcon, PhoneMissedIcon, PhoneOutgoingIcon, VideoIcon } from "lucide-react";
import { useEffect } from "react";
import { useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { getInitials } from "../hooks/useSelectedConversation";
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
  const users = useChatStore((state) => state.users);
  const getUsers = useChatStore((state) => state.getUsers);
  const openDirectConversation = useChatStore((state) => state.openDirectConversation);

  useEffect(() => {
    fetchCallHistory();
    getUsers();
  }, [fetchCallHistory, getUsers]);

  const handleQuickCall = async (userId, callType) => {
    const conv = await openDirectConversation(userId);
    if (conv?._id) {
      navigate("/");
      const peer = users.find((u) => String(u._id) === String(userId));
      if (peer) {
        initiateCall({
          conversationId: conv._id,
          callType,
          peer: {
            name: peer.fullName,
            avatarUrl: peer.profilePic,
            initials: getInitials(peer.fullName),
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
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
            Call History
          </h2>

          {isHistoryLoading ? (
            <div className="ca-glass-card py-12 text-center text-sm text-[var(--ca-text-secondary)]">
              Loading call history...
            </div>
          ) : callHistory.length === 0 ? (
            <div className="ca-glass-card flex flex-col items-center gap-2 py-12 text-center">
              <PhoneIcon className="size-10 text-[var(--ca-text-muted)]" />
              <p className="text-sm font-semibold">No calls yet</p>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Start a voice or video call from any chat or contact.
              </p>
            </div>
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
                        <p className="truncate text-sm font-semibold">{peerName}</p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ca-text-secondary)]">
                          {isMissed ? (
                            <PhoneMissedIcon className="size-3.5 text-[var(--ca-danger)]" />
                          ) : isCaller ? (
                            <PhoneOutgoingIcon className="size-3.5 text-[var(--ca-success)]" />
                          ) : (
                            <PhoneIncomingIcon className="size-3.5 text-[var(--ca-accent-cyan)]" />
                          )}
                          <span>{call.callType === "VIDEO" ? "Video call" : "Voice call"}</span>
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
                          onPress={() => handleQuickCall(peer._id, "AUDIO")}
                        >
                          <PhoneIcon className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          isIconOnly
                          isDisabled={callState !== "IDLE"}
                          aria-label={`Video call ${peerName}`}
                          onPress={() => handleQuickCall(peer._id, "VIDEO")}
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
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
            Quick Dial
          </h2>
          <div className="ca-glass-card space-y-2 p-3">
            {users.slice(0, 8).map((u) => (
              <div
                key={u._id}
                className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 hover:bg-[var(--ca-glass-hover)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar className="size-8 shrink-0">
                    <Avatar.Image alt={u.fullName} src={u.profilePic} />
                    <Avatar.Fallback className="text-xs">{getInitials(u.fullName)}</Avatar.Fallback>
                  </Avatar>
                  <span className="truncate text-xs font-medium">{u.fullName}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    isIconOnly
                    isDisabled={callState !== "IDLE"}
                    aria-label={`Call ${u.fullName}`}
                    onPress={() => handleQuickCall(u._id, "AUDIO")}
                  >
                    <PhoneIcon className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    isIconOnly
                    isDisabled={callState !== "IDLE"}
                    aria-label={`Video call ${u.fullName}`}
                    onPress={() => handleQuickCall(u._id, "VIDEO")}
                  >
                    <VideoIcon className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
