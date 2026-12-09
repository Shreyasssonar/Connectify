import { Avatar, Button } from "@heroui/react";
import { MessageSquareIcon, XIcon } from "lucide-react";
import { AvatarWithOnlineIndicator } from "../chat/AvatarWithOnlineIndicator";
import { getInitials } from "../../hooks/useSelectedConversation";
import { useAuthStore } from "../../store/useAuthStore";

export function UserProfilePreview({ user, isStarting = false, onStartChat, onClose }) {
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  if (!user) return null;

  const isOnline = Boolean(user.isOnline || onlineUsers.includes(String(user._id)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="User profile preview"
    >
      <div className="w-full max-w-sm rounded-2xl border border-border bg-background p-5 text-center shadow-2xl">
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" isIconOnly aria-label="Close profile" onPress={onClose}>
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="mx-auto mb-3 flex justify-center">
          <AvatarWithOnlineIndicator isOnline={isOnline}>
            <Avatar className="size-20">
              <Avatar.Image alt={user.displayName} src={user.avatar} />
              <Avatar.Fallback className="text-xl font-bold">
                {getInitials(user.displayName)}
              </Avatar.Fallback>
            </Avatar>
          </AvatarWithOnlineIndicator>
        </div>

        <h2 className="text-lg font-bold">{user.displayName}</h2>
        {user.username ? <p className="text-xs text-muted">@{user.username}</p> : null}
        <p className={`mt-1 text-xs font-medium ${isOnline ? "text-success" : "text-muted"}`}>
          {isOnline ? "Online" : "Offline"}
        </p>

        {user.bio ? <p className="mt-3 text-sm text-muted">{user.bio}</p> : null}

        <div className="mt-5">
          <Button
            variant="primary"
            fullWidth
            isDisabled={isStarting}
            onPress={() => onStartChat?.(user)}
          >
            <MessageSquareIcon className="size-4" />
            {isStarting ? "Opening chat..." : "Start Chat"}
          </Button>
        </div>
      </div>
    </div>
  );
}
