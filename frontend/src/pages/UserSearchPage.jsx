import { ArrowLeftIcon, LoaderIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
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
    <div className="min-h-dvh bg-background p-4 text-foreground sm:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-1.5 text-xs font-medium hover:bg-surface"
            >
              <ArrowLeftIcon className="size-3.5" /> Chats
            </Link>
            <h1 className="text-xl font-bold">Find People</h1>
          </div>
        </div>

        <UserSearchInput value={query} onChange={setQuery} />

        {error ? (
          <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            {error}
          </div>
        ) : null}

        {isLoading && results.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted">
            <LoaderIcon className="size-4 animate-spin text-accent" />
            <span>Searching Connectify users...</span>
          </div>
        ) : results.length === 0 ? (
          <EmptyUserSearch hasQuery={Boolean(query.trim())} />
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
    </div>
  );
}
