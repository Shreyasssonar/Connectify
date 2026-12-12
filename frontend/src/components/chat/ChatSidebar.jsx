import { Button } from "@heroui/react";
import { CompassIcon, MessageSquareIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import {
  getConversationDisplay,
  useSelectedConversation,
} from "../../hooks/useSelectedConversation";
import { formatMessageTime } from "../../lib/utils";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { useConversationPrefsStore } from "../../store/useConversationPrefsStore";
import { ConversationRow } from "./ConversationRow";

function getLastMessagePreview(lastMsg, conversation, display) {
  if (!lastMsg) {
    return conversation.type === "GROUP" ? `${display.memberCount} members` : "";
  }
  if (lastMsg.deletedAt) return "Message deleted";
  if (lastMsg.text) return lastMsg.text;
  if (lastMsg.messageType === "AUDIO" || lastMsg.audio) return "Voice message";
  if (lastMsg.messageType === "FILE" || lastMsg.fileUrl) return lastMsg.fileName || "Document";
  if (lastMsg.image) return "Photo";
  if (lastMsg.video) return "Video";
  return "";
}

function mapConversationForList(conversation, authUser, onlineUsers) {
  const display = getConversationDisplay(conversation, authUser, onlineUsers);
  const lastMessageText = getLastMessagePreview(conversation.lastMessage, conversation, display);

  return {
    conversationId: conversation._id,
    id: conversation._id,
    type: conversation.type,
    name: display.name,
    avatarUrl: display.avatarUrl,
    initials: display.initials,
    isOnline: display.isOnline,
    subtitle: lastMessageText,
    lastMessageTime: conversation.lastMessageAt ? formatMessageTime(conversation.lastMessageAt) : "",
    unreadCount: conversation.unreadCount || 0,
    peer: {
      name: display.name,
      avatarUrl: display.avatarUrl,
      initials: display.initials,
      isOnline: display.isOnline,
    },
  };
}

export default function ChatSidebar({ initialFilter = "all" }) {
  const [filter, setFilter] = useState(initialFilter); // all | unread | groups

  const conversations = useChatStore((state) => state.conversations);
  const isConversationsLoading = useChatStore((state) => state.isConversationsLoading);
  const searchQuery = useChatStore((state) => state.searchQuery);
  const setSearchQuery = useChatStore((state) => state.setSearchQuery);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const setCreateGroupOpen = useChatStore((state) => state.setCreateGroupOpen);

  const pinnedIds = useConversationPrefsStore((state) => state.pinnedIds);
  const mutedIds = useConversationPrefsStore((state) => state.mutedIds);

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);

  const { activeConversationId, isLargeScreen } = useSelectedConversation();

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const conversationItems = conversations.map((conversation) =>
    mapConversationForList(conversation, authUser, onlineUsers),
  );

  const unreadCountTotal = conversationItems.reduce((acc, c) => acc + (c.unreadCount > 0 ? 1 : 0), 0);

  const filteredConversations = conversationItems
    .filter((c) => {
      if (filter === "unread" && c.unreadCount <= 0) return false;
      if (filter === "groups" && c.type !== "GROUP") return false;
      if (normalizedSearchQuery && !c.peer.name.toLowerCase().includes(normalizedSearchQuery)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aPinned = pinnedIds.includes(String(a.id)) ? 1 : 0;
      const bPinned = pinnedIds.includes(String(b.id)) ? 1 : 0;
      return bPinned - aPinned;
    });

  const filters = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread", count: unreadCountTotal },
    { id: "groups", label: "Groups" },
  ];

  return (
    <aside
      className={`w-full shrink-0 flex-col overflow-hidden border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:w-[260px] ${
        !isLargeScreen && activeConversationId ? "hidden lg:flex" : "flex"
      }`}
    >
      {/* 56px Top Header aligned across all columns */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4">
        <h2 className="text-base font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          {initialFilter === "groups" ? "Channels" : "Messages"}
        </h2>
        <div className="flex items-center gap-1">
          <Link
            to="/find-people"
            aria-label="Discover people"
            title="Discover people"
            className="flex size-8 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <CompassIcon className="size-4" strokeWidth={2} />
          </Link>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="New group"
            title="New group"
            onPress={() => setCreateGroupOpen(true)}
            className="size-8 rounded-[8px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <PlusIcon className="size-4" strokeWidth={2.2} />
          </Button>
        </div>
      </div>

      <div className="shrink-0 px-3 pt-3 pb-2">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations..."
            className="ca-glass-input h-9 w-full rounded-[8px] pl-8.5 pr-8 text-[13px]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <XIcon className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 pb-2.5">
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={[
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors duration-150",
                active
                  ? "bg-[var(--accent-primary)] text-white"
                  : "bg-[var(--bg-surface-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <span>{f.label}</span>
              {f.count > 0 ? (
                <span className="rounded-full bg-white/20 px-1.5 text-[10px] font-bold">
                  {f.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="ca-scroll flex-1 space-y-1 overflow-y-auto p-2">
        {isConversationsLoading && conversations.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            Loading conversations...
          </p>
        ) : conversations.length === 0 ? (
          <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[var(--bg-surface-elevated)] text-[var(--text-muted)]">
              <MessageSquareIcon className="size-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                No conversations yet
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                Discover people or start a conversation to get connected.
              </p>
            </div>
            <Link
              to="/find-people"
              className="ca-btn-gradient mt-1 inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[11px] font-semibold text-white"
            >
              <CompassIcon className="size-3.5" />
              Discover People
            </Link>
          </div>
        ) : filteredConversations.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            No conversations found.
          </p>
        ) : (
          filteredConversations.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              user={conversation}
              selected={conversation.id === activeConversationId}
              isPinned={pinnedIds.includes(String(conversation.id))}
              isMuted={mutedIds.includes(String(conversation.id))}
              onSelect={() => setActiveConversationId(conversation.id)}
            />
          ))
        )}
      </div>
    </aside>
  );
}
