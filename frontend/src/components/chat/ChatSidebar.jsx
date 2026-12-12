import { Button } from "@heroui/react";
import { MessageSquarePlusIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useState } from "react";
import {
  getConversationDisplay,
  getInitials,
  useSelectedConversation,
} from "../../hooks/useSelectedConversation";
import { formatMessageTime } from "../../lib/utils";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { useConversationPrefsStore } from "../../store/useConversationPrefsStore";
import { ConversationRow } from "./ConversationRow";

function mapConversationForList(conversation, authUser, onlineUsers) {
  const display = getConversationDisplay(conversation, authUser, onlineUsers);
  const lastMsg = conversation.lastMessage;
  const lastMessageText = lastMsg
    ? lastMsg.deletedAt
      ? "Message deleted"
      : lastMsg.text || (lastMsg.image ? "Photo" : lastMsg.video ? "Video" : "")
    : conversation.type === "GROUP"
      ? `${display.memberCount} members`
      : "";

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

function mapUserForList(user, onlineUsers) {
  return {
    conversationId: user._id,
    id: user._id,
    name: user.fullName,
    avatarUrl: user.profilePic,
    initials: getInitials(user.fullName),
    isOnline: onlineUsers.includes(String(user._id)),
    peer: {
      name: user.fullName,
      avatarUrl: user.profilePic,
      initials: getInitials(user.fullName),
      isOnline: onlineUsers.includes(String(user._id)),
    },
  };
}

export default function ChatSidebar({ initialFilter = "all" }) {
  const [filter, setFilter] = useState(initialFilter); // all | unread | groups | people

  const conversations = useChatStore((state) => state.conversations);
  const users = useChatStore((state) => state.users);
  const searchQuery = useChatStore((state) => state.searchQuery);
  const setSearchQuery = useChatStore((state) => state.setSearchQuery);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const openDirectConversation = useChatStore((state) => state.openDirectConversation);
  const setCreateGroupOpen = useChatStore((state) => state.setCreateGroupOpen);

  const pinnedIds = useConversationPrefsStore((state) => state.pinnedIds);
  const mutedIds = useConversationPrefsStore((state) => state.mutedIds);

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);

  const { activeConversationId, isLargeScreen } = useSelectedConversation();

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const conversationUsers = conversations.map((conversation) =>
    mapConversationForList(conversation, authUser, onlineUsers),
  );
  const allUsers = users.map((user) => mapUserForList(user, onlineUsers));

  const unreadCountTotal = conversationUsers.reduce((acc, c) => acc + (c.unreadCount > 0 ? 1 : 0), 0);

  const filteredConversations = conversationUsers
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

  const filteredUsers = normalizedSearchQuery
    ? allUsers.filter((u) => u.name.toLowerCase().includes(normalizedSearchQuery))
    : allUsers;

  const filters = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread", count: unreadCountTotal },
    { id: "groups", label: "Groups" },
    { id: "people", label: "People" },
  ];

  return (
    <aside
      className={`ca-glass-panel w-full shrink-0 flex-col overflow-hidden border-r border-[var(--ca-glass-border)] lg:w-80 ${
        !isLargeScreen && activeConversationId ? "hidden lg:flex" : "flex"
      }`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-3.5">
        <h2 className="text-lg font-bold tracking-tight text-[var(--ca-text-primary)]">Chats</h2>
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="New chat"
            title="New chat"
            onPress={() => setFilter("people")}
            className="rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-glass-bg)] text-[var(--ca-text-primary)] hover:bg-[var(--ca-glass-hover)]"
          >
            <MessageSquarePlusIcon className="size-4" strokeWidth={2} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="New group"
            title="New group"
            onPress={() => setCreateGroupOpen(true)}
            className="rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-glass-bg)] text-[var(--ca-text-primary)] hover:bg-[var(--ca-glass-hover)]"
          >
            <PlusIcon className="size-4" strokeWidth={2.2} />
          </Button>
        </div>
      </div>

      <div className="shrink-0 px-3 pb-2.5">
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ca-text-muted)]"
            aria-hidden
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats or people..."
            className="ca-glass-input h-9 w-full rounded-xl pl-9 pr-8 text-xs"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)]"
            >
              <XIcon className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--ca-glass-border)] px-3 pb-3">
        {filters.map((f) => {
          const active = filter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={[
                "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-all",
                active
                  ? "ca-btn-gradient text-white"
                  : "border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]",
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
        {filter === "people" ? (
          filteredUsers.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[var(--ca-text-muted)]">
              No people match your search.
            </p>
          ) : (
            filteredUsers.map((user) => (
              <ConversationRow
                key={user.id}
                user={user}
                selected={false}
                onSelect={() => openDirectConversation(user.id)}
              />
            ))
          )
        ) : filteredConversations.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-[var(--ca-text-muted)]">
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
