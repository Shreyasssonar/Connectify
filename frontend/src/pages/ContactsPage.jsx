import { Avatar, Button } from "@heroui/react";
import { CompassIcon, MessageSquareIcon, PhoneIcon, SearchIcon, UsersIcon, VideoIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { CardGridSkeleton, EmptyState } from "../components/ui/StateViews";
import { StatusBadge } from "../components/ui/StatusBadge";
import { deriveContactsFromConversations, getInitials } from "../hooks/useSelectedConversation";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { useChatStore } from "../store/useChatStore";

export default function ContactsPage() {
  const navigate = useNavigate();
  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  const conversations = useChatStore((state) => state.conversations);
  const isConversationsLoading = useChatStore((state) => state.isConversationsLoading);
  const getConversations = useChatStore((state) => state.getConversations);
  const openDirectConversation = useChatStore((state) => state.openDirectConversation);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const callState = useCallStore((state) => state.callState);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all"); // all | online
  const [openingId, setOpeningId] = useState(null);

  useEffect(() => {
    getConversations();
  }, [getConversations]);

  const contacts = useMemo(
    () => deriveContactsFromConversations(conversations, authUser?._id),
    [conversations, authUser?._id],
  );

  const normalized = query.trim().toLowerCase();
  const filtered = contacts.filter((u) => {
    const isOnline = onlineUsers.includes(String(u._id));
    if (filter === "online" && !isOnline) return false;
    if (
      normalized &&
      !u.fullName?.toLowerCase().includes(normalized) &&
      !u.email?.toLowerCase().includes(normalized) &&
      !u.username?.toLowerCase().includes(normalized)
    ) {
      return false;
    }
    return true;
  });

  const handleMessage = async (userId) => {
    setOpeningId(userId);
    try {
      const conv = await openDirectConversation(userId);
      if (conv?._id) navigate("/");
    } finally {
      setOpeningId(null);
    }
  };

  const handleCall = async (user, callType) => {
    const conv = await openDirectConversation(user._id);
    if (conv?._id) {
      navigate("/");
      initiateCall({
        conversationId: conv._id,
        callType,
        peer: {
          name: user.fullName,
          avatarUrl: user.profilePic,
          initials: getInitials(user.fullName),
        },
      });
    }
  };

  return (
    <AppShell
      title="Contacts"
      description="People you have connected with on Connectify."
      headerActions={
        <Link
          to="/find-people"
          className="ca-btn-gradient inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold text-white"
        >
          <CompassIcon className="size-3.5" />
          Discover People
        </Link>
      }
    >
      <div className="space-y-5">
        <div className="ca-glass-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter contacts by name or email..."
              className="ca-glass-input h-10 w-full rounded-[8px] pl-9 pr-3 text-sm"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: "all", label: `All (${contacts.length})` },
              {
                id: "online",
                label: `Online (${contacts.filter((u) => onlineUsers.includes(String(u._id))).length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={[
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150",
                  filter === tab.id
                    ? "bg-[var(--accent-primary)] text-white"
                    : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]",
                ].join(" ")}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isConversationsLoading && contacts.length === 0 ? (
          <CardGridSkeleton count={6} cols="sm:grid-cols-2 lg:grid-cols-3" />
        ) : contacts.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="No contacts yet"
            description="Discover people on Connectify to start connecting."
            action={
              <Link
                to="/find-people"
                className="ca-btn-gradient inline-flex items-center gap-1.5 rounded-[8px] px-4 py-2 text-xs font-semibold text-white"
              >
                <CompassIcon className="size-3.5" />
                Discover People
              </Link>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={UsersIcon}
            title="No contacts found"
            description="Try a different filter or discover new people on Connectify."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((user) => {
              const isOnline = onlineUsers.includes(String(user._id));
              return (
                <div
                  key={user._id}
                  className="ca-glass-card flex items-center justify-between gap-3 p-3.5 transition-colors duration-150 hover:bg-[var(--bg-surface-hover)]/40 sm:flex-col sm:items-stretch sm:justify-between sm:p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-11 shrink-0 ring-1 ring-[var(--border-subtle)]">
                      <Avatar.Image alt={user.fullName} src={user.profilePic} />
                      <Avatar.Fallback className="bg-[var(--accent-primary)]/20 text-xs font-semibold">
                        {getInitials(user.fullName)}
                      </Avatar.Fallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {user.fullName}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {user.username ? `@${user.username}` : user.email}
                      </p>
                      <div className="mt-1">
                        <StatusBadge variant={isOnline ? "online" : "offline"} />
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 sm:pt-1">
                    <Button
                      size="sm"
                      variant="primary"
                      isDisabled={openingId === user._id}
                      className="ca-btn-gradient h-8 flex-1 rounded-[8px] px-3 text-xs font-semibold"
                      onPress={() => handleMessage(user._id)}
                    >
                      <MessageSquareIcon className="size-3.5" />
                      <span className="hidden sm:inline">
                        {openingId === user._id ? "Opening..." : "Message"}
                      </span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      isDisabled={callState !== "IDLE"}
                      aria-label={`Voice call ${user.fullName}`}
                      title="Voice call"
                      onPress={() => handleCall(user, "AUDIO")}
                      className="size-8 rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <PhoneIcon className="size-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      isIconOnly
                      isDisabled={callState !== "IDLE"}
                      aria-label={`Video call ${user.fullName}`}
                      title="Video call"
                      onPress={() => handleCall(user, "VIDEO")}
                      className="size-8 rounded-[8px] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <VideoIcon className="size-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
