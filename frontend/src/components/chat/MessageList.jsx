import { useEffect, useRef } from "react";
import { Button, SearchField } from "@heroui/react";
import { PinIcon, XIcon } from "lucide-react";
import useScrollToBottom from "../../hooks/useScrollToBottom";
import { MessageBubble } from "./MessageBubble";
import { GroupSystemMessage } from "./GroupSystemMessage";
import { NoConversationPlaceholder } from "./NoConversationPlaceholder";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { useChatStore } from "../../store/useChatStore";
import { formatMessageTime } from "../../lib/utils";

function formatDateHeading(dateStr) {
  if (!dateStr) return "Today";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "Today";
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isSameDay) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return "Yesterday";
  }

  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function MessageList() {
  const { activeConversation, activeConversationId } = useSelectedConversation();
  const pinnedMessages = useChatStore((state) => state.pinnedMessages);
  const isPinsPanelOpen = useChatStore((state) => state.isPinsPanelOpen);
  const togglePinsPanel = useChatStore((state) => state.togglePinsPanel);
  const unpinMessage = useChatStore((state) => state.unpinMessage);

  const isSearchOpen = useChatStore((state) => state.isSearchOpen);
  const toggleSearchPanel = useChatStore((state) => state.toggleSearchPanel);
  const searchMessagesQuery = useChatStore((state) => state.searchMessagesQuery);
  const searchResults = useChatStore((state) => state.searchResults);
  const isSearchingMessages = useChatStore((state) => state.isSearchingMessages);
  const searchMessages = useChatStore((state) => state.searchMessages);
  const jumpToMessage = useChatStore((state) => state.jumpToMessage);
  const highlightedMessageId = useChatStore((state) => state.highlightedMessageId);

  const lastMessageId = activeConversation?.messages.at(-1)?.id;
  const messagesScrollRef = useScrollToBottom(activeConversationId, lastMessageId);
  const searchDebounceRef = useRef(null);

  useEffect(() => {
    if (!highlightedMessageId || !messagesScrollRef.current) return;
    const target = messagesScrollRef.current.querySelector(
      `[data-message-id="${highlightedMessageId}"]`,
    );
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightedMessageId, messagesScrollRef]);

  const handleSearchChange = (value) => {
    clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      searchMessages(value, activeConversationId || "");
    }, 250);
    useChatStore.setState({ searchMessagesQuery: value });
  };

  const typingNames = activeConversation?.typingNames || [];

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {isSearchOpen ? (
        <div className="ca-glass-panel border-b border-[var(--ca-glass-border)] p-3">
          <div className="flex items-center gap-2">
            <SearchField
              aria-label="Search messages"
              value={searchMessagesQuery}
              onChange={handleSearchChange}
              className="flex-1"
            >
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder="Search messages in this chat..." />
                {searchMessagesQuery ? <SearchField.ClearButton /> : null}
              </SearchField.Group>
            </SearchField>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="Close search"
              onPress={() => toggleSearchPanel(false)}
            >
              <XIcon className="size-4" />
            </Button>
          </div>
          {searchMessagesQuery.trim() ? (
            <div className="ca-scroll mt-2 max-h-48 space-y-1 overflow-y-auto">
              {isSearchingMessages ? (
                <p className="py-2 text-center text-xs text-[var(--ca-text-muted)]">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="py-2 text-center text-xs text-[var(--ca-text-muted)]">
                  No matching messages found.
                </p>
              ) : (
                searchResults.map((result) => (
                  <button
                    key={result._id}
                    type="button"
                    onClick={() => jumpToMessage(result.conversationId, result._id)}
                    className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[var(--ca-glass-hover)]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold">
                        {result.senderId?.fullName || "User"}:{" "}
                      </span>
                      <span className="truncate text-[var(--ca-text-secondary)]">{result.text}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-[var(--ca-text-muted)]">
                      {formatMessageTime(result.createdAt)}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {activeConversation && isPinsPanelOpen ? (
        <div className="ca-glass-panel border-b border-[var(--ca-glass-border)] px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <PinIcon className="size-3.5 text-[var(--ca-accent-secondary)]" />
              Pinned Messages ({pinnedMessages.length})
            </span>
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="Close pinned messages"
              onPress={() => togglePinsPanel(false)}
            >
              <XIcon className="size-3.5" />
            </Button>
          </div>
          {pinnedMessages.length === 0 ? (
            <p className="py-1 text-xs text-[var(--ca-text-muted)]">
              No pinned messages in this conversation.
            </p>
          ) : (
            <div className="ca-scroll max-h-36 space-y-1 overflow-y-auto">
              {pinnedMessages.map((pin) => {
                const msg = pin.messageId;
                if (!msg) return null;
                return (
                  <div
                    key={msg._id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--ca-bg-deep)]/70 px-2.5 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => jumpToMessage(activeConversationId, msg._id)}
                      className="min-w-0 flex-1 truncate text-left hover:underline"
                    >
                      {msg.deletedAt
                        ? "This message was deleted"
                        : msg.text || "Media attachment"}
                    </button>
                    <button
                      type="button"
                      onClick={() => unpinMessage(activeConversationId, msg._id)}
                      className="shrink-0 text-[11px] font-medium text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)]"
                    >
                      Unpin
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {activeConversation ? (
        <div
          ref={messagesScrollRef}
          className="ca-scroll flex flex-1 flex-col overflow-y-auto overscroll-contain bg-[var(--bg-canvas)] px-4 py-4 sm:px-6"
        >
          {activeConversation.messages.map((message, idx) => {
            const label = formatDateHeading(message.createdAt);
            const prev = idx > 0 ? activeConversation.messages[idx - 1] : null;
            const prevLabel = prev ? formatDateHeading(prev.createdAt) : "";
            const showDate = idx === 0 || label !== prevLabel;

            const isGrouped =
              Boolean(prev) &&
              !showDate &&
              prev.messageType !== "SYSTEM" &&
              message.messageType !== "SYSTEM" &&
              String(prev.senderId || prev.role) === String(message.senderId || message.role) &&
              Math.abs(new Date(message.createdAt).getTime() - new Date(prev.createdAt).getTime()) <
                3 * 60 * 1000;

            return (
              <div key={message.id} className={isGrouped ? "mt-1" : idx === 0 ? "" : "mt-4"}>
                {showDate ? (
                  <div className="my-3 flex justify-center">
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {label}
                    </span>
                  </div>
                ) : null}

                {message.messageType === "SYSTEM" ? (
                  <GroupSystemMessage message={message} />
                ) : (
                  <MessageBubble
                    message={message}
                    isGrouped={isGrouped}
                    isHighlighted={String(highlightedMessageId) === String(message.id)}
                  />
                )}
              </div>
            );
          })}

          {typingNames.length > 0 ? (
            <div className="flex items-center gap-2 pt-1 text-xs text-[var(--ca-accent-cyan)]">
              <span className="flex gap-1">
                <span className="size-1.5 animate-bounce rounded-full bg-[var(--ca-accent-cyan)]" />
                <span
                  className="size-1.5 animate-bounce rounded-full bg-[var(--ca-accent-cyan)]"
                  style={{ animationDelay: "120ms" }}
                />
                <span
                  className="size-1.5 animate-bounce rounded-full bg-[var(--ca-accent-cyan)]"
                  style={{ animationDelay: "240ms" }}
                />
              </span>
              <span>
                {typingNames.length === 1
                  ? `${typingNames[0]} is typing...`
                  : `${typingNames.length} people typing...`}
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <NoConversationPlaceholder />
      )}
    </div>
  );
}
