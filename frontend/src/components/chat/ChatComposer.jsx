import { Button, TextArea } from "@heroui/react";
import { ImageIcon, LoaderIcon, PencilIcon, ReplyIcon, SendHorizontalIcon, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import useKeyboardSound from "../../hooks/useKeyboardSound";
import { useChatStore } from "../../store/useChatStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";

export function ChatComposer() {
  const composerText = useChatStore((state) => state.composerText);
  const isSoundEnabled = useChatStore((state) => state.isSoundEnabled);
  const sendMediaMessage = useChatStore((state) => state.sendMediaMessage);
  const isSendingMedia = useChatStore((state) => state.isSendingMedia);
  const sendTextMessage = useChatStore((state) => state.sendTextMessage);
  const setComposerText = useChatStore((state) => state.setComposerText);
  const replyingTo = useChatStore((state) => state.replyingTo);
  const clearReplyingTo = useChatStore((state) => state.clearReplyingTo);
  const editingMessage = useChatStore((state) => state.editingMessage);
  const clearEditingMessage = useChatStore((state) => state.clearEditingMessage);
  const emitTypingStart = useChatStore((state) => state.emitTypingStart);
  const emitTypingStop = useChatStore((state) => state.emitTypingStop);

  const { activeConversation, activeConversationId } = useSelectedConversation();
  const canSendMessages = activeConversation?.canSendMessages !== false;
  const { playRandomKeyStrokeSound } = useKeyboardSound();
  const mediaInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    return () => {
      clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  const playSoundIfEnabled = () => {
    if (isSoundEnabled) playRandomKeyStrokeSound();
  };

  const handleSend = async () => {
    clearTimeout(typingTimeoutRef.current);
    const didSendMessage = await sendTextMessage(activeConversationId);
    if (didSendMessage) playSoundIfEnabled();
  };

  const handleComposerTextChange = (event) => {
    const value = event.target.value;
    setComposerText(value);
    playSoundIfEnabled();

    if (!activeConversationId || editingMessage) return;

    if (value.trim()) {
      emitTypingStart(activeConversationId);
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        emitTypingStop(activeConversationId);
      }, 2500);
    } else {
      clearTimeout(typingTimeoutRef.current);
      emitTypingStop(activeConversationId);
    }
  };

  const handleMediaPick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const didSendMessage = await sendMediaMessage({
      conversationId: activeConversationId,
      file,
    });

    if (didSendMessage) playSoundIfEnabled();
  };

  return (
    <footer className="shrink-0 border-t border-border px-1.5 pb-2 pt-2 sm:px-2">
      {replyingTo ? (
        <div className="mx-auto mb-2 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <ReplyIcon className="size-3.5 shrink-0 text-accent" />
            <div className="min-w-0">
              <p className="font-semibold text-accent">Replying to {replyingTo.senderName}</p>
              <p className="truncate text-muted">
                {replyingTo.text || "Media attachment"}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Cancel reply"
            onPress={clearReplyingTo}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      ) : null}

      {editingMessage ? (
        <div className="mx-auto mb-2 flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <PencilIcon className="size-3.5 shrink-0 text-accent" />
            <div className="min-w-0">
              <p className="font-semibold text-accent">Editing message</p>
              <p className="truncate text-muted">{editingMessage.text}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Cancel editing"
            onPress={clearEditingMessage}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      ) : null}

      {isSendingMedia ? (
        <div className="mx-auto mb-2 flex max-w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-muted">
          <LoaderIcon
            className="size-4 shrink-0 animate-spin text-accent"
            strokeWidth={2}
            aria-hidden
          />
          <span className="truncate">Uploading media...</span>
        </div>
      ) : null}
      {!canSendMessages ? (
        <div className="py-2 text-center text-xs text-muted">
          Only admins and owners can send messages in this group.
        </div>
      ) : (
      <div className="mx-auto flex w-full max-w-full items-end gap-1.5 px-0.5 sm:gap-2 sm:px-1">
        <input
          ref={mediaInputRef}
          type="file"
          accept="image/*,video/*"
          className="sr-only"
          disabled={isSendingMedia || Boolean(editingMessage)}
          tabIndex={-1}
          aria-hidden
          onChange={handleMediaPick}
        />
        <Button
          variant="ghost"
          isIconOnly
          isDisabled={isSendingMedia || Boolean(editingMessage)}
          className="size-9 shrink-0 touch-manipulation self-end text-accent"
          onPress={() => mediaInputRef.current?.click()}
        >
          <ImageIcon className="size-5 sm:size-6" strokeWidth={2} />
        </Button>
        <TextArea
          fullWidth
          variant="secondary"
          placeholder={editingMessage ? "Edit message..." : "Connectify"}
          rows={1}
          value={composerText}
          onChange={handleComposerTextChange}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              handleSend();
            }
          }}
          className="flex-1 rounded-full"
        />

        <Button variant="primary" isIconOnly isDisabled={!composerText.trim()} onPress={handleSend}>
          <SendHorizontalIcon className="size-5" />
        </Button>
      </div>
      )}
    </footer>
  );
}
