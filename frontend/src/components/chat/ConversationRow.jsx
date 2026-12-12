import { Avatar } from "@heroui/react";
import { BellOffIcon, PinIcon } from "lucide-react";
import { AvatarWithOnlineIndicator } from "./AvatarWithOnlineIndicator";

export function ConversationRow({ user, selected, isPinned = false, isMuted = false, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={[
        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all",
        selected
          ? "border border-[var(--ca-glass-border-strong)] bg-[var(--ca-glass-hover)] shadow-sm"
          : "border border-transparent hover:bg-[var(--ca-glass-hover)]/60",
      ].join(" ")}
    >
      <AvatarWithOnlineIndicator isOnline={user.isOnline ?? false}>
        <Avatar className="size-11 shrink-0">
          <Avatar.Image alt={user.name} src={user.avatarUrl} />
          <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/20 text-xs font-semibold text-[var(--ca-text-primary)]">
            {user.initials}
          </Avatar.Fallback>
        </Avatar>
      </AvatarWithOnlineIndicator>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold text-[var(--ca-text-primary)]">
            <span className="truncate">{user.name}</span>
            {isPinned ? (
              <PinIcon className="size-3 shrink-0 text-[var(--ca-accent-cyan)]" aria-label="Pinned" />
            ) : null}
            {isMuted ? (
              <BellOffIcon
                className="size-3 shrink-0 text-[var(--ca-text-muted)]"
                aria-label="Muted"
              />
            ) : null}
          </p>
          {user.lastMessageTime ? (
            <span className="shrink-0 text-[11px] text-[var(--ca-text-muted)]">
              {user.lastMessageTime}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="truncate text-xs text-[var(--ca-text-secondary)]">
            {user.subtitle || (user.isOnline ? "Online" : "No messages yet")}
          </p>
          {user.unreadCount > 0 ? (
            <span className="ca-btn-gradient flex min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white">
              {user.unreadCount > 99 ? "99+" : user.unreadCount}
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}
