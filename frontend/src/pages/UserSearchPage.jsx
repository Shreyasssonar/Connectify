import { LoaderIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { useUserDiscoveryStore } from "../store/useUserDiscoveryStore";
import { useChatStore } from "../store/useChatStore";
import { UserSearchInput } from "../components/users/UserSearchInput";
import { UserSearchResults } from "../components/users/UserSearchResults";
import { UserProfilePreview } from "../components/users/UserProfilePreview";
import { EmptyUserSearch } from "../components/users/EmptyUserSearch";

export default function UserSearchPage() {
  const navigate = useNavigate();
  const query = useUserDiscoveryStore((state) => state.query);
  const results = useUserDiscoveryStore((state) => state.results);
  const pagination = useUserDiscoveryStore((state) => state.pagination);
  const isLoading = useUserDiscoveryStore((state) => state.isLoading);
  const error = useUserDiscoveryStore((state) => state.error);
  const selectedProfile = useUserDiscoveryStore((state) => state.selectedProfile);
  const setQuery = useUserDiscoveryStore((state) => state.setQuery);
  const setSelectedProfile = useUserDiscoveryStore((state) => state.setSelectedProfile);
  const searchUsers = useUserDiscoveryStore((state) => state.searchUsers);

  const openDirectConversation = useChatStore((state) => state.openDirectConversation);

  const [startingUserId, setStartingUserId] = useState(null);
  const debounceRef = useRef(null);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      searchUsers(query, 1);
    }, 300);

    return () => clearTimeout(debounceRef.current);
  }, [query, searchUsers]);

  const handleStartChat = async (user) => {
    if (!user?._id) return;
    setStartingUserId(user._id);
    try {
      const conversation = await openDirectConversation(user._id);
      if (conversation?._id) {
        setSelectedProfile(null);
        navigate("/");
      }
    } finally {
      setStartingUserId(null);
    }
  };

  return (
    <AppShell
      title="Discover People"
      description="Find Connectify users by name, username, or email and start a conversation."
    >
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="ca-glass-card p-4">
          <UserSearchInput value={query} onChange={setQuery} />
        </div>

        {error ? (
          <div className="rounded-2xl border border-[var(--ca-danger)]/30 bg-[var(--ca-danger)]/10 p-3.5 text-sm text-[var(--ca-danger)]">
            {error}
          </div>
        ) : null}

        {isLoading && results.length === 0 ? (
          <div className="ca-glass-card flex items-center justify-center gap-2 py-12 text-sm text-[var(--ca-text-secondary)]">
            <LoaderIcon className="size-4 animate-spin text-[var(--ca-accent-primary)]" />
            <span>Searching Connectify users...</span>
          </div>
        ) : results.length === 0 ? (
          <div className="ca-glass-card p-6">
            <EmptyUserSearch hasQuery={Boolean(query.trim())} />
          </div>
        ) : (
          <UserSearchResults
            users={results}
            hasMore={pagination.hasMore}
            isLoading={isLoading}
            startingUserId={startingUserId}
            onLoadMore={() => searchUsers(query, (pagination.page || 1) + 1)}
            onStartChat={handleStartChat}
            onViewProfile={setSelectedProfile}
          />
        )}
      </div>

      <UserProfilePreview
        user={selectedProfile}
        isStarting={Boolean(selectedProfile && String(startingUserId) === String(selectedProfile._id))}
        onStartChat={handleStartChat}
        onClose={() => setSelectedProfile(null)}
      />
    </AppShell>
  );
}
