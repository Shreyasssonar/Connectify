import { Avatar, Button } from "@heroui/react";
import {
  CalendarIcon,
  FileImageIcon,
  LoaderIcon,
  MessageSquareIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { axiosInstance } from "../../lib/axios";
import { formatMessageTime } from "../../lib/utils";
import { getConversationDisplay, getInitials } from "../../hooks/useSelectedConversation";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { useMeetingStore } from "../../store/useMeetingStore";

export function GlobalSearchModal({ isOpen, onClose }) {
  const [query, setQuery] = useState("");
  const [remoteUsers, setRemoteUsers] = useState([]);
  const [remoteMessages, setRemoteMessages] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  const inputRef = useRef(null);
  const navigate = useNavigate();

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  const conversations = useChatStore((state) => state.conversations);
  const users = useChatStore((state) => state.users);
  const messages = useChatStore((state) => state.messages);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const openDirectConversation = useChatStore((state) => state.openDirectConversation);
  const jumpToMessage = useChatStore((state) => state.jumpToMessage);
  const meetings = useMeetingStore((state) => state.meetings);

  useEffect(() => {
    if (isOpen) {
      const id = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(id);
    }
  }, [isOpen]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!isOpen || !trimmed) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const [usersRes, msgsRes] = await Promise.allSettled([
          axiosInstance.get(`/users/search?q=${encodeURIComponent(trimmed)}&limit=5`),
          axiosInstance.get(`/messages/search?q=${encodeURIComponent(trimmed)}&limit=6`),
        ]);
        if (cancelled) return;

        if (usersRes.status === "fulfilled") {
          setRemoteUsers(usersRes.value.data?.users || usersRes.value.data || []);
        }
        if (msgsRes.status === "fulfilled") {
          setRemoteMessages(msgsRes.value.data?.messages || msgsRes.value.data || []);
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const matchedConversations = conversations
    .map((c) => ({ raw: c, display: getConversationDisplay(c, authUser, onlineUsers) }))
    .filter(({ display }) => !q || display.name.toLowerCase().includes(q))
    .slice(0, 5);

  const matchedGroups = matchedConversations.filter(({ raw }) => raw.type === "GROUP");
  const matchedDirect = matchedConversations.filter(({ raw }) => raw.type !== "GROUP");

  const localUsers = users
    .filter((u) => !q || u.fullName?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q))
    .slice(0, 5);

  const displayUsers = remoteUsers.length > 0 ? remoteUsers : localUsers;

  const matchedMeetings = meetings
    .filter((m) => !q || m.title?.toLowerCase().includes(q))
    .slice(0, 4);

  const matchedMedia = messages
    .filter(
      (m) =>
        !m.deletedAt &&
        (m.image || m.video) &&
        (!q || (m.text || "").toLowerCase().includes(q) || "photo video media".includes(q)),
    )
    .slice(0, 4);

  const handleOpenConversation = (convId) => {
    setActiveConversationId(convId);
    onClose();
    navigate("/");
  };

  const handleOpenUser = async (userId) => {
    const conv = await openDirectConversation(userId);
    onClose();
    if (conv?._id) navigate("/");
  };

  const handleJumpMessage = (msg) => {
    onClose();
    navigate("/");
    setTimeout(() => {
      jumpToMessage(msg.conversationId, msg._id);
    }, 50);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 backdrop-blur-xs sm:pt-20"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global search"
    >
      <div
        className="ca-glass-elevated flex max-h-[75dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--ca-glass-border)] px-4 py-3">
          <SearchIcon className="size-4.5 shrink-0 text-[var(--ca-accent-cyan)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (!val.trim()) {
                setRemoteUsers([]);
                setRemoteMessages([]);
                setIsSearching(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
            }}
            placeholder="Search conversations, people, messages, groups, meetings, files..."
            className="w-full bg-transparent text-sm text-[var(--ca-text-primary)] placeholder:text-[var(--ca-text-muted)] focus:outline-none"
          />
          {isSearching ? (
            <LoaderIcon className="size-4 shrink-0 animate-spin text-[var(--ca-accent-primary)]" />
          ) : null}
          <Button variant="ghost" size="sm" isIconOnly aria-label="Close search" onPress={onClose}>
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="ca-scroll flex-1 space-y-4 overflow-y-auto p-4">
          {/* Conversations */}
          {matchedDirect.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
                Conversations
              </p>
              {matchedDirect.map(({ raw, display }) => (
                <button
                  key={raw._id}
                  type="button"
                  onClick={() => handleOpenConversation(raw._id)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                >
                  <Avatar className="size-8 shrink-0">
                    <Avatar.Image alt={display.name} src={display.avatarUrl} />
                    <Avatar.Fallback className="text-xs">{display.initials}</Avatar.Fallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{display.name}</p>
                  </div>
                  <MessageSquareIcon className="size-4 text-[var(--ca-text-muted)]" />
                </button>
              ))}
            </div>
          ) : null}

          {/* Groups */}
          {matchedGroups.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
                Groups
              </p>
              {matchedGroups.map(({ raw, display }) => (
                <button
                  key={raw._id}
                  type="button"
                  onClick={() => handleOpenConversation(raw._id)}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ca-accent-primary)]/20 text-[var(--ca-accent-secondary)]">
                    <UsersIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{display.name}</p>
                    <p className="text-xs text-[var(--ca-text-muted)]">
                      {display.memberCount} members
                    </p>
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {/* People */}
          {displayUsers.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
                People
              </p>
              {displayUsers.map((u) => {
                const name = u.displayName || u.fullName || "User";
                return (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => handleOpenUser(u._id)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                  >
                    <Avatar className="size-8 shrink-0">
                      <Avatar.Image alt={name} src={u.avatar || u.profilePic} />
                      <Avatar.Fallback className="text-xs">{getInitials(name)}</Avatar.Fallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{name}</p>
                      {u.username ? (
                        <p className="truncate text-xs text-[var(--ca-text-muted)]">@{u.username}</p>
                      ) : null}
                    </div>
                    <UserIcon className="size-4 text-[var(--ca-text-muted)]" />
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Messages */}
          {remoteMessages.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
                Messages
              </p>
              {remoteMessages.map((msg) => (
                <button
                  key={msg._id}
                  type="button"
                  onClick={() => handleJumpMessage(msg)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--ca-accent-cyan)]">
                      {msg.senderId?.fullName || "Member"}
                    </p>
                    <p className="truncate text-sm text-[var(--ca-text-primary)]">{msg.text}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--ca-text-muted)]">
                    {formatMessageTime(msg.createdAt)}
                  </span>
                </button>
              ))}
            </div>
          ) : null}

          {/* Meetings */}
          {matchedMeetings.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
                Meetings
              </p>
              {matchedMeetings.map((m) => (
                <button
                  key={m._id}
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(`/meetings/${m._id}`);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--ca-accent-blue)]/20 text-[var(--ca-accent-blue)]">
                    <CalendarIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.title}</p>
                    <p className="text-xs text-[var(--ca-text-muted)]">{m.status}</p>
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {/* Files & Media */}
          {matchedMedia.length > 0 ? (
            <div className="space-y-1.5">
              <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
                Files & Media
              </p>
              {matchedMedia.map((m) => (
                <button
                  key={m._id}
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("/media");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                    <FileImageIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {m.image ? "Image attachment" : "Video attachment"}
                    </p>
                    {m.text ? (
                      <p className="truncate text-xs text-[var(--ca-text-muted)]">{m.text}</p>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          ) : null}

          {!isSearching &&
          matchedConversations.length === 0 &&
          displayUsers.length === 0 &&
          remoteMessages.length === 0 &&
          matchedMeetings.length === 0 &&
          matchedMedia.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--ca-text-muted)]">
              No results found for &ldquo;{query}&rdquo;.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
