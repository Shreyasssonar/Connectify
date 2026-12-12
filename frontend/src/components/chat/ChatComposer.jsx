import { Button, TextArea } from "@heroui/react";
import {
  ImageIcon,
  LoaderIcon,
  MicIcon,
  PencilIcon,
  ReplyIcon,
  SendHorizontalIcon,
  SmileIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useChatStore } from "../../store/useChatStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";

const COMPOSER_EMOJIS = [
  "😀", "😂", "😍", "🥳", "😎", "🤔",
  "👍", "👏", "🙏", "❤️", "🔥", "🎉",
  "✨", "💯", "🚀", "👀", "🤝", "✅",
];

export function ChatComposer() {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const composerText = useChatStore((state) => state.composerText);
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
  const mediaInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const mediaRecorderRef = useRef(null);

  useEffect(() => {
    return () => {
      clearTimeout(typingTimeoutRef.current);
      clearInterval(recordingTimerRef.current);
    };
  }, []);

  const handleSend = async () => {
    clearTimeout(typingTimeoutRef.current);
    setEmojiOpen(false);
    await sendTextMessage(activeConversationId);
  };

  const handleComposerTextChange = (event) => {
    const value = event.target.value;
    setComposerText(value);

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

    await sendMediaMessage({
      conversationId: activeConversationId,
      file,
    });
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      clearInterval(recordingTimerRef.current);
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      setRecordingSeconds(0);
      toast("Voice note recorded (audio upload is not yet enabled on server)");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Microphone recording is not supported in this browser");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      setIsRecording(true);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      toast.error("Microphone permission denied");
    }
  };

  const formatRecTime = (secs) =>
    `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

  return (
    <footer className="ca-glass-panel relative shrink-0 border-t border-[var(--ca-glass-border)] px-2.5 pb-2.5 pt-2 sm:px-4">
      {replyingTo ? (
        <div className="mx-auto mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/70 px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <ReplyIcon className="size-3.5 shrink-0 text-[var(--ca-accent-cyan)]" />
            <div className="min-w-0">
              <p className="font-semibold text-[var(--ca-accent-cyan)]">
                Replying to {replyingTo.senderName}
              </p>
              <p className="truncate text-[var(--ca-text-secondary)]">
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
        <div className="mx-auto mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/70 px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <PencilIcon className="size-3.5 shrink-0 text-[var(--ca-accent-secondary)]" />
            <div className="min-w-0">
              <p className="font-semibold text-[var(--ca-accent-secondary)]">Editing message</p>
              <p className="truncate text-[var(--ca-text-secondary)]">{editingMessage.text}</p>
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
        <div className="mx-auto mb-2 flex max-w-full items-center gap-2 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/70 px-3 py-2 text-sm text-[var(--ca-text-secondary)]">
          <LoaderIcon
            className="size-4 shrink-0 animate-spin text-[var(--ca-accent-primary)]"
            strokeWidth={2}
            aria-hidden
          />
          <span className="truncate">Uploading media...</span>
        </div>
      ) : null}

      {emojiOpen ? (
        <div className="ca-glass-elevated absolute bottom-16 left-3 z-20 grid grid-cols-6 gap-1 rounded-2xl p-2.5">
          {COMPOSER_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                setComposerText(`${composerText}${emoji}`);
                setEmojiOpen(false);
              }}
              className="rounded-lg p-1.5 text-base transition-transform hover:scale-115 hover:bg-[var(--ca-glass-hover)]"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}

      {!canSendMessages ? (
        <div className="py-2 text-center text-xs text-[var(--ca-text-muted)]">
          Only admins and owners can send messages in this group.
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-full items-end gap-1.5">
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
            aria-label="Attach image or video"
            title="Attach image or video"
            className="size-9 shrink-0 self-end text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]"
            onPress={() => mediaInputRef.current?.click()}
          >
            <ImageIcon className="size-5" strokeWidth={2} />
          </Button>

          <Button
            variant="ghost"
            isIconOnly
            aria-label="Insert emoji"
            title="Emoji"
            className="size-9 shrink-0 self-end text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]"
            onPress={() => setEmojiOpen((v) => !v)}
          >
            <SmileIcon className="size-5" strokeWidth={2} />
          </Button>

          <TextArea
            fullWidth
            variant="secondary"
            placeholder={isRecording ? `Recording ${formatRecTime(recordingSeconds)}...` : editingMessage ? "Edit message..." : "Type a message..."}
            rows={1}
            value={composerText}
            onChange={handleComposerTextChange}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                handleSend();
              }
            }}
            className="ca-glass-input flex-1 rounded-2xl"
          />

          <Button
            variant={isRecording ? "danger" : "ghost"}
            isIconOnly
            aria-label={isRecording ? "Stop recording" : "Record voice message"}
            title={isRecording ? "Stop recording" : "Voice message"}
            className="size-9 shrink-0 self-end"
            onPress={handleToggleRecording}
          >
            {isRecording ? <SquareIcon className="size-4" /> : <MicIcon className="size-4.5" />}
          </Button>

          <Button
            variant="primary"
            isIconOnly
            isDisabled={!composerText.trim()}
            aria-label="Send message"
            className="ca-btn-gradient size-10 shrink-0 rounded-full"
            onPress={handleSend}
          >
            <SendHorizontalIcon className="size-4.5" />
          </Button>
        </div>
      )}
    </footer>
  );
}
