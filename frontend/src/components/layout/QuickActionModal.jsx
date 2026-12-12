import { Avatar, Button } from "@heroui/react";
import { MessageSquareIcon, PhoneIcon, SearchIcon, VideoIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { getInitials } from "../../hooks/useSelectedConversation";
import { useAuthStore } from "../../store/useAuthStore";
import { useCallStore } from "../../store/useCallStore";
import { useChatStore } from "../../store/useChatStore";

const MODE_META = {
  chat: {
    title: "New Chat",
    subtitle: "Select a person to start messaging.",
    icon: MessageSquareIcon,
  },
  audio: {
    title: "Start Audio Call",
    subtitle: "Select a contact to start a voice call.",
    icon: PhoneIcon,
  },
  video: {
    title: "Start Video Call",
    subtitle: "Select a contact to start a video call.",
    icon: VideoIcon,
  },
};

export function QuickActionModal({ mode, onClose }) {
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState(null);
  const navigate = useNavigate();

  const users = useChatStore((state) => state.users);
  const getUsers = useChatStore((state) => state.getUsers);
  const openDirectConversation = useChatStore((state) => state.openDirectConversation);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const callState = useCallStore((state) => state.callState);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);

  useEffect(() => {
    if (mode && users.length === 0) getUsers();
  }, [mode, users.length, getUsers]);

  if (!mode) return null;

  const meta = MODE_META[mode] || MODE_META.chat;
  const Icon = meta.icon;
  const q = query.trim().toLowerCase();
  const filtered = q
    ? users.filter(
        (u) =>
          u.fullName?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q),
      )
    : users;

  const handleSelect = async (user) => {
    setBusyId(user._id);
    try {
      const conv = await openDirectConversation(user._id);
      onClose();
      navigate("/");
      if (conv?._id && (mode === "audio" || mode === "video")) {
        if (callState === "IDLE") {
          initiateCall({
            conversationId: conv._id,
            callType: mode === "video" ? "VIDEO" : "AUDIO",
            peer: {
              name: user.fullName,
              avatarUrl: user.profilePic,
              initials: getInitials(user.fullName),
              isOnline: onlineUsers.includes(String(user._id)),
            },
          });
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
    >
      <div
        className="ca-glass-elevated flex max-h-[75dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--ca-glass-border)] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-xl bg-[var(--ca-accent-primary)]/20 text-[var(--ca-accent-secondary)]">
              <Icon className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">{meta.title}</h2>
              <p className="text-[11px] text-[var(--ca-text-secondary)]">{meta.subtitle}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" isIconOnly aria-label="Close" onPress={onClose}>
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="border-b border-[var(--ca-glass-border)] p-3">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ca-text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contacts..."
              autoFocus
              className="ca-glass-input h-9 w-full rounded-xl pl-9 pr-3 text-xs"
            />
          </div>
        </div>

        <div className="ca-scroll flex-1 space-y-1 overflow-y-auto p-2.5">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--ca-text-muted)]">
              No matching contacts found.
            </p>
          ) : (
            filtered.map((user) => {
              const isOnline = onlineUsers.includes(String(user._id));
              return (
                <button
                  key={user._id}
                  type="button"
                  disabled={busyId === user._id}
                  onClick={() => handleSelect(user)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--ca-glass-hover)] disabled:opacity-50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative shrink-0">
                      <Avatar className="size-9">
                        <Avatar.Image alt={user.fullName} src={user.profilePic} />
                        <Avatar.Fallback className="text-xs">
                          {getInitials(user.fullName)}
                        </Avatar.Fallback>
                      </Avatar>
                      {isOnline ? (
                        <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-[var(--ca-success)] ring-2 ring-[var(--ca-bg-deep)]" />
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{user.fullName}</p>
                      <p className="truncate text-[11px] text-[var(--ca-text-muted)]">
                        {isOnline ? "Online" : user.email}
                      </p>
                    </div>
                  </div>
                  <Icon className="size-4 shrink-0 text-[var(--ca-accent-cyan)]" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
