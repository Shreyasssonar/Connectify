import { Button, TextArea } from "@heroui/react";
import {
  FileTextIcon,
  ImageIcon,
  LoaderIcon,
  MicIcon,
  PaperclipIcon,
  PencilIcon,
  ReplyIcon,
  SendHorizontalIcon,
  SmileIcon,
  SquareIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  createAudioFileFromChunks,
  formatAudioDuration,
  isAudioRecordingSupported,
  mapMicrophoneError,
  selectSupportedAudioMimeType,
} from "../../lib/audioRecorder";
import {
  DOCUMENT_ACCEPT,
  formatFileSize,
  getFileExtension,
  validateDocumentFile,
} from "../../lib/documentUpload";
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
  const [recordedAudio, setRecordedAudio] = useState(null); // { file, url, duration }
  const [selectedDocument, setSelectedDocument] = useState(null); // File | null
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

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
  const documentInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingSecondsRef = useRef(0);
  const discardOnStopRef = useRef(false);

  const stopStreamTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  const clearRecordedPreview = useCallback(() => {
    setRecordedAudio((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(typingTimeoutRef.current);
      clearInterval(recordingTimerRef.current);
      discardOnStopRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopStreamTracks();
      clearRecordedPreview();
    };
  }, [stopStreamTracks, clearRecordedPreview]);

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

    setUploadProgress(0);
    await sendMediaMessage({
      conversationId: activeConversationId,
      file,
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total) {
          setUploadProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
        }
      },
    });
    setUploadProgress(0);
  };

  const handleDocumentPick = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const validation = validateDocumentFile(file);
    if (!validation.valid) {
      toast.error(validation.error);
      return;
    }
    setSelectedDocument(file);
  };

  const handleSendDocument = async () => {
    if (!selectedDocument || !activeConversationId) return;
    setUploadProgress(0);
    const ok = await sendMediaMessage({
      conversationId: activeConversationId,
      file: selectedDocument,
      onUploadProgress: (progressEvent) => {
        if (progressEvent.total) {
          setUploadProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
        }
      },
    });
    setUploadProgress(0);
    if (ok) {
      setSelectedDocument(null);
    }
  };

  const startRecording = async () => {
    if (!isAudioRecordingSupported()) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }

    clearRecordedPreview();
    audioChunksRef.current = [];
    discardOnStopRef.current = false;
    recordingSecondsRef.current = 0;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = selectSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        clearInterval(recordingTimerRef.current);
        stopStreamTracks();
        setIsRecording(false);
        setRecordingSeconds(0);
        toast.error("Voice recording was interrupted.");
      };

      recorder.onstop = () => {
        clearInterval(recordingTimerRef.current);
        stopStreamTracks();
        setIsRecording(false);

        const wasDiscarded = discardOnStopRef.current;
        discardOnStopRef.current = false;

        if (wasDiscarded) {
          audioChunksRef.current = [];
          setRecordingSeconds(0);
          return;
        }

        const file = createAudioFileFromChunks(
          audioChunksRef.current,
          recorder.mimeType || mimeType,
        );
        audioChunksRef.current = [];

        if (!file) {
          setRecordingSeconds(0);
          toast.error("Recording was empty. Please try again.");
          return;
        }

        const url = URL.createObjectURL(file);
        setRecordedAudio({
          file,
          url,
          duration: recordingSecondsRef.current,
        });
        setRecordingSeconds(0);
      };

      // Handle external microphone disconnection
      stream.getTracks().forEach((track) => {
        track.onended = () => {
          if (recorder.state !== "inactive") {
            recorder.stop();
          }
        };
      });

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordingSeconds(0);
      setIsRecording(true);
      recordingTimerRef.current = setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
      }, 1000);
    } catch (error) {
      stopStreamTracks();
      setIsRecording(false);
      setRecordingSeconds(0);
      toast.error(mapMicrophoneError(error));
    }
  };

  const stopRecording = () => {
    clearInterval(recordingTimerRef.current);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      discardOnStopRef.current = false;
      recorder.stop();
    } else {
      stopStreamTracks();
      setIsRecording(false);
    }
  };

  const cancelRecording = () => {
    clearInterval(recordingTimerRef.current);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      discardOnStopRef.current = true;
      recorder.stop();
    } else {
      stopStreamTracks();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
    clearRecordedPreview();
  };

  const handleSendVoiceMessage = async () => {
    if (!recordedAudio?.file || !activeConversationId) return;
    const ok = await sendMediaMessage({
      conversationId: activeConversationId,
      file: recordedAudio.file,
      audioDuration: recordedAudio.duration,
    });
    if (ok) {
      clearRecordedPreview();
    }
  };

  return (
    <footer className="pb-safe relative shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 pt-2.5 sm:px-5">
      {isOffline ? (
        <div
          role="status"
          className="mb-2 rounded-[8px] border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-center text-xs font-medium text-amber-300"
        >
          You are offline. Messages sent now will wait for retry once connected.
        </div>
      ) : null}
      {replyingTo ? (
        <div className="mx-auto mb-2 flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <ReplyIcon className="size-3.5 shrink-0 text-[var(--accent-primary)]" />
            <div className="min-w-0">
              <p className="font-semibold text-[var(--accent-primary)]">
                Replying to {replyingTo.senderName}
              </p>
              <p className="truncate text-[var(--text-secondary)]">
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
        <div className="mx-auto mb-2 flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <PencilIcon className="size-3.5 shrink-0 text-[var(--accent-primary)]" />
            <div className="min-w-0">
              <p className="font-semibold text-[var(--accent-primary)]">Editing message</p>
              <p className="truncate text-[var(--text-secondary)]">{editingMessage.text}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Cancel edit"
            onPress={clearEditingMessage}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      ) : null}

      {isSendingMedia ? (
        <div className="mx-auto mb-2 flex max-w-full flex-col gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2 text-sm text-[var(--text-secondary)]">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 truncate">
              <LoaderIcon
                className="size-4 shrink-0 animate-spin text-[var(--accent-primary)]"
                strokeWidth={2}
                aria-hidden
              />
              <span className="truncate">Uploading media...</span>
            </span>
            {uploadProgress > 0 ? (
              <span className="nexus-tabular text-xs font-medium text-[var(--text-primary)]">
                {uploadProgress}%
              </span>
            ) : null}
          </div>
          {uploadProgress > 0 ? (
            <div className="h-1 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {selectedDocument && !isSendingMedia ? (
        <div className="mx-auto mb-2 flex items-center justify-between gap-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]">
              <FileTextIcon className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {selectedDocument.name}
              </p>
              <p className="text-[11px] uppercase text-[var(--text-secondary)]">
                {getFileExtension(selectedDocument.name)} • {formatFileSize(selectedDocument.size)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="Cancel document upload"
              title="Cancel"
              onPress={() => setSelectedDocument(null)}
              className="size-8 rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--status-live)]"
            >
              <XIcon className="size-4" />
            </Button>
            <Button
              variant="primary"
              size="sm"
              aria-label="Send document"
              onPress={handleSendDocument}
              className="ca-btn-gradient h-8 rounded-[8px] px-3 text-xs font-semibold text-white"
            >
              <SendHorizontalIcon className="size-3.5" />
              Send
            </Button>
          </div>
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
              className="rounded-lg p-1.5 text-base transition-transform hover:scale-115 hover:bg-[var(--bg-surface-hover)]"
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}

      {!canSendMessages ? (
        <div className="py-2 text-center text-xs text-[var(--text-muted)]">
          Only admins and owners can send messages in this group.
        </div>
      ) : isRecording ? (
        <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--status-live)]/40 bg-[var(--bg-surface-elevated)] px-3 py-2">
          <div className="flex items-center gap-2.5">
            <span className="size-2.5 animate-pulse rounded-full bg-[var(--status-live)]" aria-hidden />
            <span className="text-xs font-medium text-[var(--text-primary)]">Recording voice note</span>
            <span className="nexus-tabular text-xs font-semibold text-[var(--status-live)]">
              {formatAudioDuration(recordingSeconds)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Cancel recording"
              onPress={cancelRecording}
              className="rounded-[8px] text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <Trash2Icon className="size-4" />
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              aria-label="Stop recording"
              onPress={stopRecording}
              className="rounded-[8px] bg-[var(--status-live)] text-xs font-semibold text-white"
            >
              <SquareIcon className="size-3.5" />
              Stop
            </Button>
          </div>
        </div>
      ) : recordedAudio ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <audio
              controls
              src={recordedAudio.url}
              preload="metadata"
              className="h-8 max-w-xs flex-1"
            />
            <span className="nexus-tabular shrink-0 text-xs text-[var(--text-secondary)]">
              {formatAudioDuration(recordedAudio.duration)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              isDisabled={isSendingMedia}
              aria-label="Discard voice message"
              title="Discard"
              onPress={clearRecordedPreview}
              className="size-9 rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--status-live)]"
            >
              <Trash2Icon className="size-4" />
            </Button>
            <Button
              variant="primary"
              size="sm"
              isDisabled={isSendingMedia}
              aria-label="Send voice message"
              onPress={handleSendVoiceMessage}
              className="ca-btn-gradient h-9 rounded-[8px] px-3 text-xs font-semibold text-white"
            >
              <SendHorizontalIcon className="size-4" />
              Send
            </Button>
          </div>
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
          <input
            ref={documentInputRef}
            type="file"
            accept={DOCUMENT_ACCEPT}
            className="sr-only"
            disabled={isSendingMedia || Boolean(editingMessage)}
            tabIndex={-1}
            aria-hidden
            onChange={handleDocumentPick}
          />
          <Button
            variant="ghost"
            isIconOnly
            isDisabled={isSendingMedia || Boolean(editingMessage)}
            aria-label="Attach document"
            title="Attach document (PDF, Office, TXT, CSV up to 3 MB)"
            className="size-9 shrink-0 self-end rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            onPress={() => documentInputRef.current?.click()}
          >
            <PaperclipIcon className="size-4.5" strokeWidth={2} />
          </Button>
          <Button
            variant="ghost"
            isIconOnly
            isDisabled={isSendingMedia || Boolean(editingMessage)}
            aria-label="Attach image or video"
            title="Attach image or video"
            className="size-9 shrink-0 self-end rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            onPress={() => mediaInputRef.current?.click()}
          >
            <ImageIcon className="size-5" strokeWidth={2} />
          </Button>

          <Button
            variant="ghost"
            isIconOnly
            aria-label="Insert emoji"
            title="Emoji"
            className="size-9 shrink-0 self-end rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            onPress={() => setEmojiOpen((v) => !v)}
          >
            <SmileIcon className="size-5" strokeWidth={2} />
          </Button>

          <TextArea
            fullWidth
            variant="secondary"
            placeholder={editingMessage ? "Edit message..." : "Message team or press Enter to send..."}
            rows={1}
            value={composerText}
            onChange={handleComposerTextChange}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                handleSend();
              }
            }}
            className="ca-glass-input flex-1 rounded-[8px]"
          />

          <Button
            variant="ghost"
            isIconOnly
            isDisabled={isSendingMedia || Boolean(editingMessage)}
            aria-label="Record voice message"
            title="Record voice message"
            className="size-9 shrink-0 self-end rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            onPress={startRecording}
          >
            <MicIcon className="size-4.5" />
          </Button>

          <Button
            variant="primary"
            isIconOnly
            isDisabled={!composerText.trim()}
            aria-label="Send message"
            className="ca-btn-gradient size-9 shrink-0 rounded-[8px]"
            onPress={handleSend}
          >
            <SendHorizontalIcon className="size-4" />
          </Button>
        </div>
      )}
    </footer>
  );
}
