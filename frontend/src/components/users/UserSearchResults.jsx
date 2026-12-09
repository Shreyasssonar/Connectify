import { Button } from "@heroui/react";
import { UserSearchResultItem } from "./UserSearchResultItem";

export function UserSearchResults({
  users = [],
  hasMore = false,
  isLoading = false,
  startingUserId = null,
  onLoadMore,
  onStartChat,
  onViewProfile,
}) {
  return (
    <div className="space-y-2.5">
      {users.map((user) => (
        <UserSearchResultItem
          key={user._id}
          user={user}
          isStarting={String(startingUserId) === String(user._id)}
          onStartChat={onStartChat}
          onViewProfile={onViewProfile}
        />
      ))}

      {hasMore ? (
        <div className="flex justify-center pt-2">
          <Button variant="ghost" size="sm" isDisabled={isLoading} onPress={onLoadMore}>
            {isLoading ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
