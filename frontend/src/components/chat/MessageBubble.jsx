import { useState } from "react";
import {
  CheckCheckIcon,
  CheckIcon,
  ForwardIcon,
  PencilIcon,
  PinIcon,
  ReplyIcon,
  SmilePlusIcon,
  Trash2Icon,
} from "lucide-react";
import { withTransform } from "../../lib/imagekit";
import { MessageVideo } from "./MessageVideo";
import { useChatStore } from "../../store/useChatStore";
import { useAuthStore } from "../../store/useAuthStore";

// Compress + size images for the bubble (q-auto works for images; f-auto picks WebP/AVIF).
const IMAGE_TRANSFORM = "q-auto,w-640,f-auto";
const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

function groupReactions(reactions, currentUserId) {
  const grouped = new Map();
  for (const r of reactions || []) {
    if (!r?.emoji) continue;
    const entry = grouped.get(r.emoji) || { emoji: r.emoji, count: 0, reactedByMe: false };
    entry.count += 1;
    if (String(r.userId) === String(currentUserId)) {
      entry.reactedByMe = true;
    }
    grouped.set(r.emoji, entry);
  }
  return Array.from(grouped.values());
}

function MessageStatusIcon({ status }) {
  if (status === "READ") {
    return <CheckCheckIcon className="size-3.5 text-sky-300" aria-label="Read" />;
  }
  if (status === "DELIVERED") {
    return <CheckCheckIcon className="size-3.5 opacity-75" aria-label="Delivered" />;
  }
  return <CheckIcon className="size-3.5 opacity-75" aria-label="Sent" />;
}

export function MessageBubble({ message, isHighlighted = false }) {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const authUser = useAuthStore((state) => state.authUser);
  const setReplyingTo = useChatStore((state) => state.setReplyingTo);
  const setEditingMessage = useChatStore((state) => state.setEditingMessage);
  const setForwardingMessage = useChatStore((state) => state.setForwardingMessage);
  const reactToMessage = useChatStore((state) => state.reactToMessage);
  const deleteMessage = useChatStore((state) => state.deleteMessage);
  const pinMessage = useChatStore((state) => state.pinMessage);
  const unpinMessage = useChatStore((state) => state.unpinMessage);
  const jumpToMessage = useChatStore((state) => state.jumpToMessage);

  const isOwnMessage = message.role === "me";
  const isDeleted = Boolean(message.deletedAt);
  const hasImage = !isDeleted && Boolean(message.imageUrl);
  const hasVideo = !isDeleted && Boolean(message.videoUrl);
  const groupedReactions = groupReactions(message.reactions, authUser?._id);

  return (
    <div
      data-message-id={message.id}
      className={`group flex w-full flex-col ${
        isOwnMessage ? "items-end" : "items-start"
      } ${isHighlighted ? "rounded-xl bg-accent/15 p-1 transition-colors" : ""}`}
    >
      <div className={`flex max-w-[min(92%,30rem)] items-end gap-1.5 sm:max-w-[min(78%,30rem)] ${isOwnMessage ? "flex-row-reverse" : "flex-row"}`}>
        <div
          className={`rounded-2xl px-3 py-2 text-[15px] leading-snug sm:px-3.5 ${
            isOwnMessage
              ? "rounded-br-md bg-accent text-accent-foreground"
              : "rounded-bl-md bg-surface"
          }`}
        >
          {message.forwardedFrom && !isDeleted ? (
            <div
              className={`mb-1 flex items-center gap-1 text-[11px] italic ${
                isOwnMessage ? "text-accent-foreground/80" : "text-muted"
              }`}
            >
              <ForwardIcon className="size-3" />
              <span>Forwarded from {message.forwardedFrom.senderName || "User"}</span>
            </div>
          ) : null}

          {message.replyTo && !isDeleted ? (
            <button
              type="button"
              onClick={() => jumpToMessage(message.conversationId, message.replyTo.id)}
              className={`mb-1.5 block w-full rounded-lg border-l-2 px-2 py-1 text-left text-xs ${
                isOwnMessage
                  ? "border-accent-foreground/60 bg-black/15 text-accent-foreground/90"
                  : "border-accent bg-background/60 text-muted"
              }`}
            >
              <p className="font-semibold">{message.replyTo.senderName}</p>
              <p className="truncate">
                {message.replyTo.isDeleted
                  ? "Original message unavailable"
                  : message.replyTo.text || (message.replyTo.hasMedia ? "Media attachment" : "")}
              </p>
            </button>
          ) : null}

          {isDeleted ? (
            <p
              className={`text-sm italic ${
                isOwnMessage ? "text-accent-foreground/80" : "text-muted"
              }`}
            >
              This message was deleted
            </p>
          ) : (
            <>
              {hasImage ? (
                <img
                  src={withTransform(message.imageUrl, IMAGE_TRANSFORM)}
                  alt=""
                  className="mb-1.5 max-h-40 max-w-full rounded-lg object-cover sm:max-h-52 sm:rounded-xl"
                />
              ) : null}
              {hasVideo ? <MessageVideo src={message.videoUrl} /> : null}
              {message.text ? (
                <p className="whitespace-pre-wrap wrap-break-word">{message.text}</p>
              ) : null}
            </>
          )}

          <div
            className={`mt-1 flex items-center gap-1.5 text-[11px] tabular-nums ${
              isOwnMessage ? "justify-end text-accent-foreground/75" : "text-muted"
            }`}
          >
            {message.editedAt && !isDeleted ? <span>(edited)</span> : null}
            <span>{message.time}</span>
            {isOwnMessage && !isDeleted ? <MessageStatusIcon status={message.status} /> : null}
          </div>
        </div>

        {!isDeleted ? (
          <div className="relative flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              title="React"
              aria-label="React to message"
              onClick={() => setShowEmojiPicker((v) => !v)}
              className="rounded-md p-1 text-muted hover:bg-surface hover:text-foreground"
            >
              <SmilePlusIcon className="size-3.5" />
            </button>
            <button
              type="button"
              title="Reply"
              aria-label="Reply to message"
              onClick={() =>
                setReplyingTo({
                  id: message.id,
                  senderName: message.senderName,
                  text: message.text,
                  imageUrl: message.imageUrl,
                  videoUrl: message.videoUrl,
                })
              }
              className="rounded-md p-1 text-muted hover:bg-surface hover:text-foreground"
            >
              <ReplyIcon className="size-3.5" />
            </button>
            <button
              type="button"
              title="Forward"
              aria-label="Forward message"
              onClick={() =>
                setForwardingMessage({
                  id: message.id,
                  conversationId: message.conversationId,
                  text: message.text,
                })
              }
              className="rounded-md p-1 text-muted hover:bg-surface hover:text-foreground"
            >
              <ForwardIcon className="size-3.5" />
            </button>
            <button
              type="button"
              title={message.isPinned ? "Unpin" : "Pin"}
              aria-label={message.isPinned ? "Unpin message" : "Pin message"}
              onClick={() =>
                message.isPinned
                  ? unpinMessage(message.conversationId, message.id)
                  : pinMessage(message.conversationId, message.id)
              }
              className={`rounded-md p-1 hover:bg-surface ${
                message.isPinned ? "text-accent" : "text-muted hover:text-foreground"
              }`}
            >
              <PinIcon className="size-3.5" />
            </button>
            {isOwnMessage && message.text ? (
              <button
                type="button"
                title="Edit"
                aria-label="Edit message"
                onClick={() => setEditingMessage({ id: message.id, text: message.text })}
                className="rounded-md p-1 text-muted hover:bg-surface hover:text-foreground"
              >
                <PencilIcon className="size-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              title={isOwnMessage ? "Delete for everyone" : "Delete for me"}
              aria-label="Delete message"
              onClick={() =>
                deleteMessage(
                  message.conversationId,
                  message.id,
                  isOwnMessage ? "everyone" : "me",
                )
              }
              className="rounded-md p-1 text-muted hover:bg-surface hover:text-danger"
            >
              <Trash2Icon className="size-3.5" />
            </button>

            {showEmojiPicker ? (
              <div
                className={`absolute bottom-7 z-20 flex items-center gap-1 rounded-full border border-border bg-background px-2 py-1 shadow-lg ${
                  isOwnMessage ? "right-0" : "left-0"
                }`}
              >
                {QUICK_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      reactToMessage(message.conversationId, message.id, emoji);
                      setShowEmojiPicker(false);
                    }}
                    className="rounded-full p-0.5 text-sm transition-transform hover:scale-125"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {groupedReactions.length > 0 && !isDeleted ? (
        <div className="mt-1 flex flex-wrap gap-1 px-1">
          {groupedReactions.map((r) => (
            <button
              key={r.emoji}
              type="button"
              onClick={() => reactToMessage(message.conversationId, message.id, r.emoji)}
              className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs ${
                r.reactedByMe
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-border bg-surface text-foreground"
              }`}
            >
              <span>{r.emoji}</span>
              <span className="text-[10px] font-medium">{r.count}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
