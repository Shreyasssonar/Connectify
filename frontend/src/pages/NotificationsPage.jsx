import { Avatar } from "@heroui/react";
import { BellIcon, CalendarIcon, MessageSquareIcon, PhoneMissedIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { getConversationDisplay, getInitials } from "../hooks/useSelectedConversation";
import { formatMessageTime } from "../lib/utils";
import { useAuthStore } from "../store/useAuthStore";
import { useCallStore } from "../store/useCallStore";
import { useChatStore } from "../store/useChatStore";
import { useMeetingStore } from "../store/useMeetingStore";

const TABS = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "mentions", label: "Mentions" },
  { id: "calls", label: "Calls" },
  { id: "meetings", label: "Meetings" },
];

export default function NotificationsPage() {
  const [tab, setTab] = useState("all");
  const navigate = useNavigate();

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  const conversations = useChatStore((state) => state.conversations);
  const getConversations = useChatStore((state) => state.getConversations);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const callHistory = useCallStore((state) => state.callHistory);
  const fetchCallHistory = useCallStore((state) => state.fetchCallHistory);
  const meetings = useMeetingStore((state) => state.meetings);
  const fetchMeetings = useMeetingStore((state) => state.fetchMeetings);

  useEffect(() => {
    getConversations();
    fetchCallHistory();
    fetchMeetings("upcoming", 1);
  }, [getConversations, fetchCallHistory, fetchMeetings]);

  const items = [];

  for (const conv of conversations) {
    if ((conv.unreadCount || 0) > 0) {
      const display = getConversationDisplay(conv, authUser, onlineUsers);
      items.push({
        id: `conv-${conv._id}`,
        category: "unread",
        title: display.name,
        subtitle: `${conv.unreadCount} unread message${conv.unreadCount > 1 ? "s" : ""}`,
        time: conv.lastMessageAt,
        avatarUrl: display.avatarUrl,
        initials: display.initials,
        icon: MessageSquareIcon,
        onClick: () => {
          setActiveConversationId(conv._id);
          navigate("/");
        },
      });
    }
  }

  for (const call of callHistory) {
    if (call.status === "MISSED" || call.status === "REJECTED") {
      const isCaller = String(call.callerId?._id || call.callerId) === String(authUser?._id);
      const peer = isCaller ? call.calleeId : call.callerId;
      const name = peer?.fullName || "Participant";
      items.push({
        id: `call-${call._id}`,
        category: "calls",
        title: name,
        subtitle: `Missed ${call.callType === "VIDEO" ? "video" : "audio"} call`,
        time: call.createdAt,
        avatarUrl: peer?.profilePic,
        initials: getInitials(name),
        icon: PhoneMissedIcon,
        onClick: () => navigate("/calls"),
      });
    }
  }

  for (const meeting of meetings) {
    items.push({
      id: `meet-${meeting._id}`,
      category: "meetings",
      title: meeting.title,
      subtitle:
        meeting.myStatus === "INVITED"
          ? "You are invited to this meeting"
          : `Meeting • ${meeting.status}`,
      time: meeting.scheduledStartAt || meeting.createdAt,
      initials: "MT",
      icon: CalendarIcon,
      onClick: () => navigate(`/meetings/${meeting._id}`),
    });
  }

  const sorted = items
    .filter((item) => tab === "all" || item.category === tab)
    .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0));

  return (
    <AppShell
      title="Notifications"
      description="Stay on top of unread messages, missed calls, and meeting updates."
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="ca-glass-card flex flex-wrap gap-2 p-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                tab === t.id
                  ? "ca-btn-gradient text-white"
                  : "border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 text-[var(--ca-text-secondary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {sorted.length === 0 ? (
          <div className="ca-glass-card flex flex-col items-center gap-2 py-14 text-center">
            <BellIcon className="size-10 text-[var(--ca-text-muted)]" />
            <p className="text-sm font-semibold">You're all caught up</p>
            <p className="text-xs text-[var(--ca-text-secondary)]">
              No notifications in this category right now.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {sorted.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="ca-glass-card flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-10 shrink-0">
                      <Avatar.Image alt={item.title} src={item.avatarUrl} />
                      <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/20 text-xs font-semibold">
                        {item.initials}
                      </Avatar.Fallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{item.title}</p>
                      <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[var(--ca-text-secondary)]">
                        <Icon className="size-3.5 shrink-0 text-[var(--ca-accent-cyan)]" />
                        <span className="truncate">{item.subtitle}</span>
                      </p>
                    </div>
                  </div>
                  {item.time ? (
                    <span className="shrink-0 text-[11px] text-[var(--ca-text-muted)]">
                      {formatMessageTime(item.time)}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
