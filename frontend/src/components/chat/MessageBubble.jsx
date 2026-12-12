import { useState } from "react";
import {
  AlertCircleIcon,
  BookmarkIcon,
  CheckCheckIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  ForwardIcon,
  ImageOffIcon,
  PencilIcon,
  PinIcon,
  ReplyIcon,
  RotateCcwIcon,
  SmilePlusIcon,
  Trash2Icon,
} from "lucide-react";
import toast from "react-hot-toast";
import { canDeleteMessageForEveryone } from "../../lib/utils";
import { formatFileSize, getFileExtension } from "../../lib/documentUpload";
import { withTransform } from "../../lib/imagekit";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { ImageLightbox } from "../ui/ImageLightbox";
import { MessageAudio } from "./MessageAudio";
import { MessageVideo } from "./MessageVideo";
import { useChatStore } from "../../store/useChatStore";
import { useAuthStore } from "../../store/useAuthStore";
import { useSavedMessagesStore } from "../../store/useSavedMessagesStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";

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
  if (status === "PENDING") {
    return <ClockIcon className="size-3.5 opacity-80" aria-label="Sending" />;
  }
  if (status === "FAILED") {
    return <AlertCircleIcon className="size-3.5 text-red-200" aria-label="Failed to send" />;
  }
  if (status === "READ") {
    return <CheckCheckIcon className="size-3.5 text-cyan-200" aria-label="Read" />;
  }
  if (status === "DELIVERED") {
    return <CheckCheckIcon className="size-3.5 opacity-80" aria-label="Delivered" />;
  }
  return <CheckIcon className="size-3.5 opacity-80" aria-label="Sent" />;
}

export function MessageBubble({ message, isHighlighted = false }) {
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showDeleteMenu, setShowDeleteMenu] = useState(false);
  const [canDeleteEveryone, setCanDeleteEveryone] = useState(false);
  const [confirmDeleteEveryone, setConfirmDeleteEveryone] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState("");
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);

  const authUser = useAuthStore((state) => state.authUser);
  const setReplyingTo = useChatStore((state) => state.setReplyingTo);
  const setEditingMessage = useChatStore((state) => state.setEditingMessage);
  const setForwardingMessage = useChatStore((state) => state.setForwardingMessage);
  const reactToMessage = useChatStore((state) => state.reactToMessage);
  const deleteMessage = useChatStore((state) => state.deleteMessage);
  const retryMessage = useChatStore((state) => state.retryMessage);
  const discardFailedMessage = useChatStore((state) => state.discardFailedMessage);
  const pinMessage = useChatStore((state) => state.pinMessage);
  const unpinMessage = useChatStore((state) => state.unpinMessage);
  const jumpToMessage = useChatStore((state) => state.jumpToMessage);

  const { activeConversation } = useSelectedConversation();
  const isSaved = useSavedMessagesStore((state) =>
    state.savedMessages.some((item) => String(item._id) === String(message.id)),
  );
  const toggleSaveMessage = useSavedMessagesStore((state) => state.toggleSaveMessage);

  const isOwnMessage = message.role === "me";
  const isDeleted = Boolean(message.deletedAt);
  const hasImage = !isDeleted && Boolean(message.imageUrl);
  const hasVideo = !isDeleted && Boolean(message.videoUrl);
  const hasAudio = !isDeleted && Boolean(message.audioUrl);
  const hasFile = !isDeleted && Boolean(message.fileUrl);
  const groupedReactions = groupReactions(message.reactions, authUser?._id);

  const handleToggleSave = () => {
    const saved = toggleSaveMessage(
      {
        _id: message.id,
        conversationId: message.conversationId,
        text: message.text,
        image: message.imageUrl,
        video: message.videoUrl,
        createdAt: message.createdAt,
      },
      {
        conversationId: message.conversationId,
        conversationName: activeConversation?.peer?.name || "Conversation",
        senderName: message.senderName || (isOwnMessage ? authUser?.fullName : "Member"),
      },
    );
    toast.success(saved ? "Saved to Saved Messages" : "Removed from Saved Messages");
  };

  return (
    <div
      data-message-id={message.id}
      className={`group flex w-full flex-col ${
        isOwnMessage ? "items-end" : "items-start"
      } ${isHighlighted ? "rounded-xl bg-[var(--ca-accent-primary)]/15 p-1 transition-colors" : ""}`}
    >
      <div
        className={`flex max-w-[min(92%,30rem)] items-end gap-1.5 sm:max-w-[min(78%,30rem)] ${
          isOwnMessage ? "flex-row-reverse" : "flex-row"
        }`}
      >
        <div
          className={`rounded-[12px] px-3.5 py-2 text-[14px] leading-[1.5] ${
            isOwnMessage ? "ca-bubble-outgoing rounded-br-xs" : "ca-bubble-incoming rounded-bl-xs"
          }`}
        >
          {message.forwardedFrom && !isDeleted ? (
            <div
              className={`mb-1 flex items-center gap-1 text-[11px] italic ${
                isOwnMessage ? "text-white/80" : "text-[var(--ca-text-muted)]"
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
              className={`mb-1.5 block w-full rounded-lg border-l-2 px-2.5 py-1 text-left text-xs ${
                isOwnMessage
                  ? "border-white/60 bg-black/20 text-white/90"
                  : "border-[var(--ca-accent-primary)] bg-[var(--ca-bg-deep)]/70 text-[var(--ca-text-secondary)]"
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
                isOwnMessage ? "text-white/75" : "text-[var(--ca-text-muted)]"
              }`}
            >
              This message was deleted
            </p>
          ) : (
            <>
              {hasImage ? (
                imageError ? (
                  <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-xs text-white/80">
                    <ImageOffIcon className="size-4 shrink-0" />
                    <span>Image unavailable</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLightboxSrc(message.imageUrl)}
                    aria-label="View full image"
                    className="mb-1.5 block overflow-hidden rounded-xl focus-visible:outline-none"
                  >
                    {!imageLoaded ? (
                      <div className="h-36 w-52 animate-pulse rounded-xl bg-black/20" aria-hidden />
                    ) : null}
                    <img
                      src={withTransform(message.imageUrl, IMAGE_TRANSFORM)}
                      alt="Shared attachment"
                      loading="lazy"
                      onLoad={() => setImageLoaded(true)}
                      onError={() => {
                        setImageLoaded(true);
                        setImageError(true);
                      }}
                      className={`max-h-56 max-w-full rounded-xl object-cover transition-opacity ${
                        imageLoaded ? "opacity-100" : "hidden opacity-0"
                      }`}
                    />
                  </button>
                )
              ) : null}
              {hasVideo ? <MessageVideo src={message.videoUrl} /> : null}
              {hasAudio ? (
                <MessageAudio
                  src={message.audioUrl}
                  duration={message.audioDuration}
                  isOwnMessage={isOwnMessage}
                />
              ) : null}
              {hasFile ? (
                <a
                  href={message.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  download={message.fileName || true}
                  className={[
                    "mb-1 flex w-full max-w-[420px] items-center gap-3 rounded-[10px] border p-2.5 transition-colors duration-150",
                    isOwnMessage
                      ? "border-white/20 bg-black/20 text-white hover:bg-black/30"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]",
                  ].join(" ")}
                >
                  <div
                    className={`flex size-9 shrink-0 items-center justify-center rounded-[8px] ${
                      isOwnMessage ? "bg-white/20 text-white" : "bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]"
                    }`}
                  >
                    <FileTextIcon className="size-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">
                      {message.fileName || "Document"}
                    </p>
                    <p
                      className={`text-[11px] uppercase ${
                        isOwnMessage ? "text-white/75" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {getFileExtension(message.fileName) || "FILE"}
                      {message.fileSize ? ` • ${formatFileSize(message.fileSize)}` : ""}
                    </p>
                  </div>
                  <DownloadIcon className="size-4 shrink-0 opacity-80" aria-hidden />
                </a>
              ) : null}
              {message.text ? (
                <p className="whitespace-pre-wrap wrap-break-word">{message.text}</p>
              ) : null}
            </>
          )}

          <div
            className={`mt-1 flex items-center gap-1.5 text-[10.5px] tabular-nums ${
              isOwnMessage ? "justify-end text-white/75" : "text-[var(--ca-text-muted)]"
            }`}
          >
            {message.editedAt && !isDeleted ? <span>(edited)</span> : null}
            <span>{message.time}</span>
            {isOwnMessage && !isDeleted ? <MessageStatusIcon status={message.status} /> : null}
          </div>
        </div>

        {!isDeleted && message.status !== "PENDING" && message.status !== "FAILED" ? (
          <div className="relative flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              title="React"
              aria-label="React to message"
              onClick={() => setShowEmojiPicker((v) => !v)}
              className="rounded-lg p-1 text-[var(--ca-text-muted)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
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
              className="rounded-lg p-1 text-[var(--ca-text-muted)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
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
              className="rounded-lg p-1 text-[var(--ca-text-muted)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
            >
              <ForwardIcon className="size-3.5" />
            </button>
            {message.text ? (
              <button
                type="button"
                title="Copy text"
                aria-label="Copy message text"
                onClick={() => {
                  navigator.clipboard?.writeText(message.text);
                  toast.success("Message copied");
                }}
                className="rounded-lg p-1 text-[var(--ca-text-muted)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
              >
                <CopyIcon className="size-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              title={isSaved ? "Remove from Saved" : "Save message"}
              aria-label={isSaved ? "Remove from Saved" : "Save message"}
              onClick={handleToggleSave}
              className={`rounded-lg p-1 hover:bg-[var(--ca-glass-hover)] ${
                isSaved
                  ? "text-[var(--ca-accent-cyan)]"
                  : "text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)]"
              }`}
            >
              <BookmarkIcon className="size-3.5" />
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
              className={`rounded-lg p-1 hover:bg-[var(--ca-glass-hover)] ${
                message.isPinned
                  ? "text-[var(--ca-accent-secondary)]"
                  : "text-[var(--ca-text-muted)] hover:text-[var(--ca-text-primary)]"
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
                className="rounded-lg p-1 text-[var(--ca-text-muted)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
              >
                <PencilIcon className="size-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              title="Delete message"
              aria-label="Delete message"
              onClick={() => {
                setShowEmojiPicker(false);
                setCanDeleteEveryone(canDeleteMessageForEveryone(message));
                setShowDeleteMenu((v) => !v);
              }}
              className="rounded-lg p-1 text-[var(--ca-text-muted)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-danger)]"
            >
              <Trash2Icon className="size-3.5" />
            </button>

            {showDeleteMenu ? (
              <div
                className={`ca-glass-elevated absolute bottom-7 z-20 w-44 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-1 shadow-xl ${
                  isOwnMessage ? "right-0" : "left-0"
                }`}
              >
                <button
                  type="button"
                  onClick={async () => {
                    setShowDeleteMenu(false);
                    await deleteMessage(message.conversationId, message.id, "me");
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
                >
                  Delete for me
                </button>
                {canDeleteEveryone ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDeleteMenu(false);
                      setConfirmDeleteEveryone(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--status-live)] hover:bg-[var(--bg-surface-hover)]"
                  >
                    Delete for everyone
                  </button>
                ) : null}
              </div>
            ) : null}

            {showEmojiPicker ? (
              <div
                className={`ca-glass-elevated absolute bottom-7 z-20 flex items-center gap-1 rounded-full px-2.5 py-1 ${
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
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors ${
                r.reactedByMe
                  ? "border-[var(--ca-accent-primary)] bg-[var(--ca-accent-primary)]/20 text-[var(--ca-text-primary)]"
                  : "border-[var(--ca-glass-border)] bg-[var(--ca-glass-bg)] text-[var(--ca-text-secondary)]"
              }`}
            >
              <span>{r.emoji}</span>
              <span className="text-[10px] font-semibold">{r.count}</span>
            </button>
          ))}
        </div>
      ) : null}
      {message.status === "FAILED" ? (
        <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-[var(--status-live)]">
          <span>{message.error || "Failed to send"}</span>
          <button
            type="button"
            onClick={() => retryMessage(message.clientTempId || message.id)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <RotateCcwIcon className="size-3" />
            Retry
          </button>
          <button
            type="button"
            onClick={() => discardFailedMessage(message.clientTempId || message.id)}
            className="rounded px-1.5 py-0.5 font-medium text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--status-live)]"
          >
            Delete
          </button>
        </div>
      ) : null}

      <ConfirmationDialog
        isOpen={confirmDeleteEveryone}
        title="Delete this message for everyone?"
        description="This message will be replaced with a deleted-message notice for all participants."
        confirmLabel={isDeleting ? "Deleting..." : "Delete for everyone"}
        cancelLabel="Cancel"
        variant="danger"
        isLoading={isDeleting}
        onCancel={() => setConfirmDeleteEveryone(false)}
        onConfirm={async () => {
          if (isDeleting) return;
          setIsDeleting(true);
          try {
            const ok = await deleteMessage(message.conversationId, message.id, "everyone");
            if (ok) setConfirmDeleteEveryone(false);
          } finally {
            setIsDeleting(false);
          }
        }}
      />

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc("")} />
    </div>
  );
}
