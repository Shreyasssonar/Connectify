import { Avatar, Button } from "@heroui/react";
import {
  BanIcon,
  BellOffIcon,
  CalendarPlusIcon,
  ImageIcon,
  LinkIcon,
  MessageSquareIcon,
  PhoneIcon,
  PinIcon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { useCallStore } from "../../store/useCallStore";
import { useChatStore } from "../../store/useChatStore";
import { useConversationPrefsStore } from "../../store/useConversationPrefsStore";
import { useMeetingStore } from "../../store/useMeetingStore";
import { StatusBadge } from "../ui/StatusBadge";
import { GroupInfoPanel } from "./GroupInfoPanel";

const URL_REGEX = /https?:\/\/[^\s]+/gi;

export function RightInfoPanel({ isOpen, onClose }) {
  const [resourceTab, setResourceTab] = useState("media"); // media | links
  const { activeConversation } = useSelectedConversation();
  const pinnedMessages = useChatStore((state) => state.pinnedMessages);
  const togglePinsPanel = useChatStore((state) => state.togglePinsPanel);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const callState = useCallStore((state) => state.callState);
  const setScheduleModalOpen = useMeetingStore((state) => state.setScheduleModalOpen);

  const mutedIds = useConversationPrefsStore((state) => state.mutedIds);
  const blockedUserIds = useConversationPrefsStore((state) => state.blockedUserIds);
  const toggleMute = useConversationPrefsStore((state) => state.toggleMute);
  const toggleBlockUser = useConversationPrefsStore((state) => state.toggleBlockUser);

  if (!activeConversation) return null;

  if (activeConversation.type === "GROUP") {
    return <GroupInfoPanel />;
  }

  if (!isOpen) return null;

  const isMuted = mutedIds.includes(String(activeConversation.id));
  const peerId = activeConversation.peer?.id || activeConversation.id;
  const isBlocked = blockedUserIds.includes(String(peerId));

  const mediaItems = (activeConversation.messages || []).filter(
    (m) => !m.deletedAt && (m.imageUrl || m.videoUrl),
  );
  const links = [];
  for (const m of activeConversation.messages || []) {
    if (m.deletedAt || !m.text) continue;
    const matches = m.text.match(URL_REGEX);
    if (matches) links.push(...matches);
  }

  return (
    <aside className="ca-scroll fixed inset-0 z-30 flex h-full w-full shrink-0 flex-col overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] lg:static lg:w-[320px]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">Contextual Workspace</h3>
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label="Close contact info"
          onPress={onClose}
          className="rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      {/* Profile Header */}
      <div className="flex flex-col items-center border-b border-[var(--ca-glass-border)] px-4 py-5 text-center">
        <Avatar className="mb-3 size-20 ring-2 ring-[var(--ca-glass-border-strong)]">
          <Avatar.Image alt={activeConversation.peer.name} src={activeConversation.peer.avatarUrl} />
          <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/25 text-xl font-bold">
            {activeConversation.peer.initials}
          </Avatar.Fallback>
        </Avatar>
        <h4 className="text-base font-bold text-[var(--ca-text-primary)]">
          {activeConversation.peer.name}
        </h4>
        <div className="mt-1.5">
          <StatusBadge variant={activeConversation.peer.isOnline ? "online" : "offline"} />
        </div>

        {/* 4 Quick Actions: Message, Audio, Video, Meet */}
        <div className="mt-5 grid w-full grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="flex flex-col items-center gap-1 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 py-2 text-[10.5px] font-medium text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
          >
            <MessageSquareIcon className="size-4" />
            <span>Message</span>
          </button>
          <button
            type="button"
            disabled={callState !== "IDLE"}
            onClick={() =>
              initiateCall({
                conversationId: activeConversation.id,
                callType: "AUDIO",
                peer: activeConversation.peer,
              })
            }
            className="flex flex-col items-center gap-1 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 py-2 text-[10.5px] font-medium text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)] disabled:opacity-40"
          >
            <PhoneIcon className="size-4" />
            <span>Audio</span>
          </button>
          <button
            type="button"
            disabled={callState !== "IDLE"}
            onClick={() =>
              initiateCall({
                conversationId: activeConversation.id,
                callType: "VIDEO",
                peer: activeConversation.peer,
              })
            }
            className="flex flex-col items-center gap-1 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 py-2 text-[10.5px] font-medium text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)] disabled:opacity-40"
          >
            <VideoIcon className="size-4" />
            <span>Video</span>
          </button>
          <button
            type="button"
            onClick={() => setScheduleModalOpen(true)}
            className="flex flex-col items-center gap-1 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 py-2 text-[10.5px] font-medium text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
          >
            <CalendarPlusIcon className="size-4" />
            <span>Meet</span>
          </button>
        </div>
      </div>

      {/* Shared Media & Links Tabs */}
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 p-1">
          <button
            type="button"
            onClick={() => setResourceTab("media")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
              resourceTab === "media"
                ? "ca-btn-gradient text-white"
                : "text-[var(--ca-text-secondary)]"
            }`}
          >
            <ImageIcon className="size-3.5" />
            Media ({mediaItems.length})
          </button>
          <button
            type="button"
            onClick={() => setResourceTab("links")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-all ${
              resourceTab === "links"
                ? "ca-btn-gradient text-white"
                : "text-[var(--ca-text-secondary)]"
            }`}
          >
            <LinkIcon className="size-3.5" />
            Links ({links.length})
          </button>
        </div>

        {resourceTab === "media" ? (
          mediaItems.length > 0 ? (
            <div className="grid grid-cols-3 gap-1.5">
              {mediaItems.slice(0, 6).map((item) => (
                <a
                  key={item.id}
                  href={item.imageUrl || item.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="aspect-square overflow-hidden rounded-lg border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]"
                >
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt=""
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-[10px] font-medium text-[var(--ca-text-muted)]">
                      VIDEO
                    </div>
                  )}
                </a>
              ))}
            </div>
          ) : (
            <p className="py-2 text-center text-xs text-[var(--ca-text-muted)]">
              No shared media yet
            </p>
          )
        ) : links.length > 0 ? (
          <div className="space-y-1.5">
            {links.slice(0, 5).map((url, i) => (
              <a
                key={`${url}-${i}`}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="block truncate rounded-lg border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 px-2.5 py-1.5 text-xs text-[var(--ca-accent-cyan)] hover:underline"
              >
                {url}
              </a>
            ))}
          </div>
        ) : (
          <p className="py-2 text-center text-xs text-[var(--ca-text-muted)]">
            No shared links yet
          </p>
        )}

        <button
          type="button"
          onClick={() => togglePinsPanel(true)}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 px-3 py-2.5 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
        >
          <span className="flex items-center gap-2 text-xs font-medium text-[var(--ca-text-secondary)]">
            <PinIcon className="size-4 text-[var(--ca-accent-secondary)]" />
            Pinned Messages
          </span>
          <span className="text-xs font-semibold text-[var(--ca-text-primary)]">
            {pinnedMessages.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = toggleMute(activeConversation.id);
            toast.success(next ? "Notifications muted" : "Notifications unmuted");
          }}
          className="flex w-full items-center justify-between rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 px-3 py-2.5 text-left transition-colors hover:bg-[var(--ca-glass-hover)]"
        >
          <span className="flex items-center gap-2 text-xs font-medium text-[var(--ca-text-secondary)]">
            <BellOffIcon className="size-4" />
            Mute Notifications
          </span>
          <span
            className={`h-5 w-9 rounded-full p-0.5 transition-colors ${
              isMuted ? "bg-[var(--ca-accent-primary)]" : "bg-white/15"
            }`}
          >
            <span
              className={`block size-4 rounded-full bg-white transition-transform ${
                isMuted ? "translate-x-4" : "translate-x-0"
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = toggleBlockUser(peerId);
            toast.success(
              next
                ? `Blocked ${activeConversation.peer.name}`
                : `Unblocked ${activeConversation.peer.name}`,
            );
          }}
          className="flex w-full items-center gap-2 rounded-xl border border-[var(--ca-danger)]/25 bg-[var(--ca-danger)]/10 px-3 py-2.5 text-left text-xs font-semibold text-[var(--ca-danger)] transition-colors hover:bg-[var(--ca-danger)]/20"
        >
          <BanIcon className="size-4" />
          <span>{isBlocked ? "Unblock User" : "Block User"}</span>
        </button>
      </div>
    </aside>
  );
}
