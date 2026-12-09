import { UserSearchIcon } from "lucide-react";

export function EmptyUserSearch({ hasQuery = false }) {
  return (
    <div className="rounded-2xl border border-dashed border-border p-10 text-center">
      <UserSearchIcon className="mx-auto mb-3 size-9 text-muted" />
      <p className="text-sm font-medium">
        {hasQuery ? "No matching Connectify users found" : "Find people on Connectify"}
      </p>
      <p className="mt-1 text-xs text-muted">
        {hasQuery
          ? "Try searching with another name, @username, or exact email address."
          : "Search by display name, @username, or email address to start a direct chat."}
      </p>
    </div>
  );
}
