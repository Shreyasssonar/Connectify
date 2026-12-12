import { Avatar, Button } from "@heroui/react";
import { MessageSquareIcon, UserIcon } from "lucide-react";
import { AvatarWithOnlineIndicator } from "../chat/AvatarWithOnlineIndicator";
import { getInitials } from "../../hooks/useSelectedConversation";
import { useAuthStore } from "../../store/useAuthStore";

export function UserSearchResultItem({
  user,
  isStarting = false,
  onStartChat,
  onViewProfile,
}) {
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  const isOnline = Boolean(user.isOnline || onlineUsers.includes(String(user._id)));

  return (
    <div className="ca-glass-card flex flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-[var(--ca-glass-hover)]">
      <button
        type="button"
        onClick={() => onViewProfile?.(user)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <AvatarWithOnlineIndicator isOnline={isOnline}>
          <Avatar className="size-11 shrink-0">
            <Avatar.Image alt={user.displayName} src={user.avatar} />
            <Avatar.Fallback className="text-sm font-semibold">
              {getInitials(user.displayName)}
            </Avatar.Fallback>
          </Avatar>
        </AvatarWithOnlineIndicator>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold">{user.displayName}</p>
            {user.username ? (
              <span className="truncate text-xs text-muted">@{user.username}</span>
            ) : null}
          </div>
          {user.bio ? (
            <p className="mt-0.5 truncate text-xs text-muted">{user.bio}</p>
          ) : (
            <p className={`mt-0.5 text-xs ${isOnline ? "text-success" : "text-muted"}`}>
              {isOnline ? "Online" : "Offline"}
            </p>
          )}
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label={`View ${user.displayName} profile`}
          onPress={() => onViewProfile?.(user)}
        >
          <UserIcon className="size-4" />
        </Button>
        <Button
          variant="primary"
          size="sm"
          isDisabled={isStarting}
          className="ca-btn-gradient rounded-xl text-xs font-semibold"
          onPress={() => onStartChat?.(user)}
        >
          <MessageSquareIcon className="size-3.5" />
          {isStarting ? "Opening..." : "Start Chat"}
        </Button>
      </div>
    </div>
  );
}
