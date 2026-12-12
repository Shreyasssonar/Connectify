import { Button } from "@heroui/react";
import { BookmarkIcon, ExternalLinkIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { formatMessageTime } from "../lib/utils";
import { useChatStore } from "../store/useChatStore";
import { useSavedMessagesStore } from "../store/useSavedMessagesStore";

export default function SavedMessagesPage() {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const savedMessages = useSavedMessagesStore((state) => state.savedMessages);
  const removeSavedMessage = useSavedMessagesStore((state) => state.removeSavedMessage);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const setHighlightedMessageId = useChatStore((state) => state.setHighlightedMessageId);

  const normalized = query.trim().toLowerCase();
  const filtered = savedMessages.filter((item) => {
    if (!normalized) return true;
    return (
      item.text?.toLowerCase().includes(normalized) ||
      item.conversationName?.toLowerCase().includes(normalized) ||
      item.senderName?.toLowerCase().includes(normalized)
    );
  });

  const handleOpenInChat = (item) => {
    if (!item.conversationId) return;
    setActiveConversationId(item.conversationId);
    setHighlightedMessageId(item._id);
    navigate("/");
  };

  return (
    <AppShell
      title="Saved Messages"
      description="Important messages, links, and media you bookmarked across chats."
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="ca-glass-card p-4">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ca-text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search saved messages..."
              className="ca-glass-input h-10 w-full rounded-xl pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="ca-glass-card flex flex-col items-center gap-2 py-14 text-center">
            <BookmarkIcon className="size-10 text-[var(--ca-accent-secondary)]" />
            <p className="text-sm font-semibold">No saved messages yet</p>
            <p className="max-w-xs text-xs text-[var(--ca-text-secondary)]">
              Hover any message in a chat and click the bookmark icon to save it here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div
                key={item._id}
                className="ca-glass-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ca-text-muted)]">
                    <span className="font-semibold text-[var(--ca-accent-cyan)]">
                      {item.conversationName}
                    </span>
                    <span>•</span>
                    <span>{item.senderName}</span>
                    <span>•</span>
                    <span>{formatMessageTime(item.createdAt)}</span>
                  </div>
                  {item.text ? (
                    <p className="text-sm text-[var(--ca-text-primary)]">{item.text}</p>
                  ) : (
                    <p className="text-xs italic text-[var(--ca-text-secondary)]">
                      {item.image ? "Image attachment" : "Video attachment"}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {item.conversationId ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="rounded-xl text-xs"
                      onPress={() => handleOpenInChat(item)}
                    >
                      <ExternalLinkIcon className="size-3.5" />
                      View
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    isIconOnly
                    aria-label="Remove saved message"
                    onPress={() => removeSavedMessage(item._id)}
                  >
                    <Trash2Icon className="size-4 text-[var(--ca-danger)]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
