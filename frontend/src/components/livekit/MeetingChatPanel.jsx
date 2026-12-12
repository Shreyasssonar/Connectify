import { Button } from "@heroui/react";
import { PencilIcon, SendHorizontalIcon, Trash2Icon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLiveKitMeetingStore } from "../../store/useLiveKitMeetingStore";
import { formatMessageTime } from "../../lib/utils";

export function MeetingChatPanel({
  isGuest = false,
  meetingId = "",
  guestToken = "",
  currentSenderId = "",
  canChat = true,
  isModerator = false,
}) {
  const activeSidebar = useLiveKitMeetingStore((state) => state.activeSidebar);
  const setActiveSidebar = useLiveKitMeetingStore((state) => state.setActiveSidebar);
  const chatMessages = useLiveKitMeetingStore((state) => state.chatMessages);
  const chatPagination = useLiveKitMeetingStore((state) => state.chatPagination);
  const fetchMeetingChat = useLiveKitMeetingStore((state) => state.fetchMeetingChat);
  const sendMeetingChat = useLiveKitMeetingStore((state) => state.sendMeetingChat);
  const editMeetingChat = useLiveKitMeetingStore((state) => state.editMeetingChat);
  const deleteMeetingChat = useLiveKitMeetingStore((state) => state.deleteMeetingChat);

  const [text, setText] = useState("");
  const [editingId, setEditingId] = useState(null);
  const listEndRef = useRef(null);

  useEffect(() => {
    if (activeSidebar === "chat" && (meetingId || guestToken)) {
      fetchMeetingChat({ isGuest, meetingId, guestToken, page: 1 });
    }
  }, [activeSidebar, isGuest, meetingId, guestToken, fetchMeetingChat]);

  useEffect(() => {
    if (activeSidebar === "chat") {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages.length, activeSidebar]);

  if (activeSidebar !== "chat") return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (editingId) {
      const ok = await editMeetingChat({
        isGuest,
        meetingId,
        guestToken,
        messageId: editingId,
        message: text,
      });
      if (ok) {
        setEditingId(null);
        setText("");
      }
      return;
    }

    const ok = await sendMeetingChat({ isGuest, meetingId, guestToken, message: text });
    if (ok) setText("");
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-xs flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-[var(--text-primary)] shadow-2xl sm:static sm:w-[320px]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <h2 className="text-sm font-semibold">Contextual Workspace • Chat</h2>
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label="Close chat"
          onPress={() => setActiveSidebar(null)}
          className="rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
        {chatPagination.hasMore ? (
          <button
            type="button"
            onClick={() =>
              fetchMeetingChat({
                isGuest,
                meetingId,
                guestToken,
                page: (chatPagination.page || 1) + 1,
              })
            }
            className="w-full rounded-lg bg-white/5 py-1.5 text-center text-[11px] text-accent hover:bg-white/10"
          >
            Load older messages
          </button>
        ) : null}

        {chatMessages.length === 0 ? (
          <p className="py-8 text-center text-zinc-400">No messages yet. Start the conversation.</p>
        ) : (
          chatMessages.map((msg) => {
            const isOwn = String(msg.senderId) === String(currentSenderId);
            return (
              <div
                key={msg._id}
                className={`group rounded-xl px-2.5 py-2 ${
                  isOwn ? "bg-accent/20" : "bg-white/5"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">
                    {msg.senderDisplayName}{" "}
                    {msg.senderType === "GUEST" ? (
                      <span className="rounded bg-white/10 px-1 py-0.5 text-[9px] font-normal">
                        Guest
                      </span>
                    ) : null}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-zinc-400">
                      {formatMessageTime(msg.createdAt)}
                    </span>
                    {isOwn ? (
                      <button
                        type="button"
                        aria-label="Edit message"
                        onClick={() => {
                          setEditingId(msg._id);
                          setText(msg.message);
                        }}
                        className="opacity-0 group-hover:opacity-100"
                      >
                        <PencilIcon className="size-3 text-zinc-300" />
                      </button>
                    ) : null}
                    {isOwn || isModerator ? (
                      <button
                        type="button"
                        aria-label="Delete message"
                        onClick={() =>
                          deleteMeetingChat({
                            isGuest,
                            meetingId,
                            guestToken,
                            messageId: msg._id,
                          })
                        }
                        className="opacity-0 group-hover:opacity-100"
                      >
                        <Trash2Icon className="size-3 text-danger" />
                      </button>
                    ) : null}
                  </div>
                </div>
                <p className="mt-1 whitespace-pre-wrap wrap-break-word text-zinc-100">
                  {msg.message}
                  {msg.editedAt ? (
                    <span className="ml-1 text-[10px] text-zinc-400">(edited)</span>
                  ) : null}
                </p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t border-white/10 p-2.5">
        {!canChat ? (
          <p className="py-1 text-center text-xs text-zinc-400">
            Chat is disabled by the host.
          </p>
        ) : (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={editingId ? "Edit message..." : "Send a message..."}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-zinc-800 px-3 py-2 text-xs text-white outline-none focus:border-accent"
            />
            {editingId ? (
              <Button
                variant="ghost"
                size="sm"
                isIconOnly
                onPress={() => {
                  setEditingId(null);
                  setText("");
                }}
              >
                <XIcon className="size-4 text-zinc-300" />
              </Button>
            ) : null}
            <Button type="submit" variant="primary" size="sm" isIconOnly isDisabled={!text.trim()}>
              <SendHorizontalIcon className="size-4" />
            </Button>
          </div>
        )}
      </form>
    </aside>
  );
}
