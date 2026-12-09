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

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {isSearchOpen ? (
        <div className="border-b border-border bg-surface/80 p-2.5 backdrop-blur-xs">
          <div className="flex items-center gap-2">
            <SearchField
              aria-label="Search messages"
              value={searchMessagesQuery}
              onChange={handleSearchChange}
              className="flex-1"
            >
              <SearchField.Group>
                <SearchField.SearchIcon />
                <SearchField.Input placeholder="Search messages..." />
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
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
              {isSearchingMessages ? (
                <p className="py-2 text-center text-xs text-muted">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="py-2 text-center text-xs text-muted">No matching messages found.</p>
              ) : (
                searchResults.map((result) => (
                  <button
                    key={result._id}
                    type="button"
                    onClick={() => jumpToMessage(result.conversationId, result._id)}
                    className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-background"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold">
                        {result.senderId?.fullName || "User"}:{" "}
                      </span>
                      <span className="truncate text-muted">{result.text}</span>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted">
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
        <div className="border-b border-border bg-surface/80 px-3 py-2 backdrop-blur-xs">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <PinIcon className="size-3.5 text-accent" />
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
            <p className="py-1 text-xs text-muted">No pinned messages in this conversation.</p>
          ) : (
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {pinnedMessages.map((pin) => {
                const msg = pin.messageId;
                if (!msg) return null;
                return (
                  <div
                    key={msg._id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-background/70 px-2.5 py-1.5 text-xs"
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
                      className="shrink-0 text-[11px] font-medium text-muted hover:text-foreground"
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
          className="flex flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain px-2 py-3 sm:px-3 sm:py-4"
        >
          <p className="mb-3 text-center text-[11px] font-medium uppercase tracking-wide text-muted">
            Today
          </p>
          {activeConversation.messages.map((message) =>
            message.messageType === "SYSTEM" ? (
              <GroupSystemMessage key={message.id} message={message} />
            ) : (
              <MessageBubble
                key={message.id}
                message={message}
                isHighlighted={String(highlightedMessageId) === String(message.id)}
              />
            ),
          )}
        </div>
      ) : (
        <NoConversationPlaceholder />
      )}
    </div>
  );
}
