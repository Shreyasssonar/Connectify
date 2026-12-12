import { Avatar, Button } from "@heroui/react";
import {
  BellOffIcon,
  CalendarPlusIcon,
  ChevronLeftIcon,
  HistoryIcon,
  InfoIcon,
  MoreVerticalIcon,
  PhoneIcon,
  PinIcon,
  SearchIcon,
  Trash2Icon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { AvatarWithOnlineIndicator } from "./AvatarWithOnlineIndicator";
import { useChatStore } from "../../store/useChatStore";
import { useCallStore } from "../../store/useCallStore";
import { useMeetingStore } from "../../store/useMeetingStore";
import { useConversationPrefsStore } from "../../store/useConversationPrefsStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";

export function ChatHeader({ isInfoPanelOpen = false, onToggleInfoPanel }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeletingChat, setIsDeletingChat] = useState(false);

  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const deleteConversation = useChatStore((state) => state.deleteConversation);
  const pinnedMessages = useChatStore((state) => state.pinnedMessages);
  const togglePinsPanel = useChatStore((state) => state.togglePinsPanel);
  const isSearchOpen = useChatStore((state) => state.isSearchOpen);
  const toggleSearchPanel = useChatStore((state) => state.toggleSearchPanel);
  const isGroupInfoOpen = useChatStore((state) => state.isGroupInfoOpen);
  const setGroupInfoOpen = useChatStore((state) => state.setGroupInfoOpen);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const callState = useCallStore((state) => state.callState);
  const setHistoryOpen = useCallStore((state) => state.setHistoryOpen);
  const setScheduleModalOpen = useMeetingStore((state) => state.setScheduleModalOpen);

  const pinnedIds = useConversationPrefsStore((state) => state.pinnedIds);
  const mutedIds = useConversationPrefsStore((state) => state.mutedIds);
  const togglePin = useConversationPrefsStore((state) => state.togglePin);
  const toggleMute = useConversationPrefsStore((state) => state.toggleMute);

  const { activeConversation, isLargeScreen } = useSelectedConversation();
  const typingNames = activeConversation?.typingNames || [];
  const typingLabel =
    typingNames.length === 1
      ? `${typingNames[0]} is typing...`
      : typingNames.length > 1
        ? `${typingNames.length} people typing...`
        : "";

  const isInfoActive =
    activeConversation?.type === "GROUP" ? isGroupInfoOpen : isInfoPanelOpen;
  const isConvPinned = activeConversation ? pinnedIds.includes(String(activeConversation.id)) : false;
  const isConvMuted = activeConversation ? mutedIds.includes(String(activeConversation.id)) : false;

  const handleToggleInfo = () => {
    if (activeConversation?.type === "GROUP") {
      setGroupInfoOpen();
    } else if (onToggleInfoPanel) {
      onToggleInfoPanel();
    }
  };

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {activeConversation && !isLargeScreen ? (
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Back to conversations"
            className="shrink-0"
            onPress={() => setActiveConversationId(null)}
          >
            <ChevronLeftIcon className="size-5" strokeWidth={2.25} />
          </Button>
        ) : null}

        {activeConversation ? (
          <>
            <AvatarWithOnlineIndicator isOnline={activeConversation.peer.isOnline ?? false}>
              <Avatar className="size-9 shrink-0">
                <Avatar.Image
                  alt={activeConversation.peer.name}
                  src={activeConversation.peer.avatarUrl}
                />
                <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/20 text-xs font-semibold">
                  {activeConversation.peer.initials}
                </Avatar.Fallback>
              </Avatar>
            </AvatarWithOnlineIndicator>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold leading-tight text-[var(--ca-text-primary)]">
                {activeConversation.peer.name}
              </p>
              <p className="truncate text-xs text-[var(--ca-text-secondary)]">
                {typingLabel ? (
                  <span className="font-medium text-[var(--ca-accent-cyan)]">{typingLabel}</span>
                ) : activeConversation.type === "GROUP" ? (
                  <span>{activeConversation.peer.subtitle}</span>
                ) : activeConversation.peer.isOnline ? (
                  <span className="font-medium text-[var(--ca-success)]">Online</span>
                ) : (
                  <span className="text-[var(--ca-text-muted)]">Offline</span>
                )}
              </p>
            </div>
          </>
        ) : (
          <p className="truncate text-xs font-medium text-[var(--ca-text-muted)]">
            Select a conversation to begin
          </p>
        )}
      </div>

      <div className="relative flex shrink-0 items-center gap-1">
        {activeConversation?.type === "DIRECT" ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={callState !== "IDLE"}
              aria-label="Start voice call"
              title="Audio call"
              onPress={() =>
                initiateCall({
                  conversationId: activeConversation.id,
                  callType: "AUDIO",
                  peer: activeConversation.peer,
                })
              }
            >
              <PhoneIcon className="size-4" strokeWidth={2} aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={callState !== "IDLE"}
              aria-label="Start video call"
              title="Video call"
              onPress={() =>
                initiateCall({
                  conversationId: activeConversation.id,
                  callType: "VIDEO",
                  peer: activeConversation.peer,
                })
              }
            >
              <VideoIcon className="size-4" strokeWidth={2} aria-hidden />
            </Button>
          </>
        ) : null}

        {activeConversation ? (
          <>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="Schedule meeting"
              title="Schedule meeting"
              onPress={() => setScheduleModalOpen(true)}
            >
              <CalendarPlusIcon className="size-4" strokeWidth={2} aria-hidden />
            </Button>

            <Button
              variant={isSearchOpen ? "secondary" : "ghost"}
              size="sm"
              isIconOnly
              aria-label="Search messages"
              aria-pressed={isSearchOpen}
              onPress={() => toggleSearchPanel()}
            >
              <SearchIcon className="size-4" strokeWidth={2} aria-hidden />
            </Button>

            <Button
              variant={isInfoActive ? "secondary" : "ghost"}
              size="sm"
              isIconOnly
              aria-label="Conversation info"
              aria-pressed={isInfoActive}
              onPress={handleToggleInfo}
            >
              <InfoIcon className="size-4" strokeWidth={2} aria-hidden />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="More actions"
              onPress={() => setMenuOpen((v) => !v)}
            >
              <MoreVerticalIcon className="size-4" strokeWidth={2} aria-hidden />
            </Button>

            {menuOpen ? (
              <div className="ca-glass-elevated absolute right-0 top-11 z-30 w-52 rounded-2xl p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const pinned = togglePin(activeConversation.id);
                    toast.success(pinned ? "Conversation pinned" : "Conversation unpinned");
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[var(--ca-glass-hover)]"
                >
                  <PinIcon className="size-3.5 text-[var(--ca-accent-cyan)]" />
                  <span>{isConvPinned ? "Unpin conversation" : "Pin conversation"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const muted = toggleMute(activeConversation.id);
                    toast.success(muted ? "Notifications muted" : "Notifications unmuted");
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[var(--ca-glass-hover)]"
                >
                  <BellOffIcon className="size-3.5" />
                  <span>{isConvMuted ? "Unmute notifications" : "Mute notifications"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    togglePinsPanel();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[var(--ca-glass-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <PinIcon className="size-3.5 text-[var(--ca-accent-secondary)]" />
                    Pinned messages
                  </span>
                  {pinnedMessages.length > 0 ? (
                    <span className="rounded-full bg-[var(--ca-accent-primary)]/25 px-1.5 text-[10px] font-bold">
                      {pinnedMessages.length}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryOpen(true);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium hover:bg-[var(--ca-glass-hover)]"
                >
                  <HistoryIcon className="size-3.5" />
                  <span>Call history</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveConversationId(null);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ca-text-secondary)] hover:bg-[var(--ca-glass-hover)]"
                >
                  <XIcon className="size-3.5" />
                  <span>Close chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteConfirmOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--status-live)] hover:bg-[var(--ca-glass-hover)]"
                >
                  <Trash2Icon className="size-3.5" />
                  <span>Delete Chat</span>
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Call history"
            onPress={() => setHistoryOpen(true)}
          >
            <HistoryIcon className="size-4" strokeWidth={2} aria-hidden />
          </Button>
        )}
      </div>

      {deleteConfirmOpen && activeConversation ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-5 shadow-2xl">
            <h3 id="delete-chat-title" className="text-base font-semibold text-[var(--text-primary)]">
              Delete this conversation?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              This action will remove the conversation from your chat list. You can start a new
              conversation later.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                isDisabled={isDeletingChat}
                onPress={() => setDeleteConfirmOpen(false)}
                className="rounded-[8px] text-xs font-medium text-[var(--text-secondary)]"
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                isDisabled={isDeletingChat}
                onPress={async () => {
                  if (isDeletingChat) return;
                  setIsDeletingChat(true);
                  try {
                    const ok = await deleteConversation(activeConversation.id);
                    if (ok) setDeleteConfirmOpen(false);
                  } finally {
                    setIsDeletingChat(false);
                  }
                }}
                className="rounded-[8px] bg-[var(--status-live)] text-xs font-semibold text-white"
              >
                {isDeletingChat ? "Deleting..." : "Delete Chat"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
