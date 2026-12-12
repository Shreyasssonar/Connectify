import { DownloadIcon, ExternalLinkIcon, FolderOpenIcon, ImageIcon, LinkIcon, SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { AppShell } from "../components/layout/AppShell";
import { useChatStore } from "../store/useChatStore";

const URL_REGEX = /https?:\/\/[^\s]+/gi;

export default function MediaFilesPage() {
  const [tab, setTab] = useState("media"); // media | files | links
  const [query, setQuery] = useState("");

  const messages = useChatStore((state) => state.messages);
  const conversations = useChatStore((state) => state.conversations);
  const getConversations = useChatStore((state) => state.getConversations);

  useEffect(() => {
    if (conversations.length === 0) getConversations();
  }, [conversations.length, getConversations]);

  // Gather real media & links from loaded messages and conversation lastMessages
  const pool = [...messages];
  for (const conv of conversations) {
    if (conv.lastMessage) pool.push(conv.lastMessage);
  }

  const seenIds = new Set();
  const uniqueMessages = pool.filter((m) => {
    const id = m?._id || m?.id;
    if (!id || seenIds.has(String(id)) || m.deletedAt) return false;
    seenIds.add(String(id));
    return true;
  });

  const mediaItems = uniqueMessages.filter((m) => m.image || m.imageUrl || m.video || m.videoUrl);
  const linkItems = [];
  for (const m of uniqueMessages) {
    if (!m.text) continue;
    const matches = m.text.match(URL_REGEX);
    if (matches) {
      for (const url of matches) {
        linkItems.push({ id: `${m._id || m.id}-${url}`, url, text: m.text });
      }
    }
  }

  const normalized = query.trim().toLowerCase();
  const filteredLinks = normalized
    ? linkItems.filter((l) => l.url.toLowerCase().includes(normalized))
    : linkItems;

  return (
    <AppShell
      title="Media & Files"
      description="Shared photos, videos, documents, and links from your conversations."
    >
      <div className="space-y-5">
        <div className="ca-glass-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-2">
            {[
              { id: "media", label: `Media (${mediaItems.length})`, icon: ImageIcon },
              { id: "files", label: "Files (0)", icon: FolderOpenIcon },
              { id: "links", label: `Links (${linkItems.length})`, icon: LinkIcon },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  tab === id
                    ? "ca-btn-gradient text-white"
                    : "border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/60 text-[var(--ca-text-secondary)]"
                }`}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ca-text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter..."
              className="ca-glass-input h-9 w-full rounded-xl pl-9 pr-3 text-xs"
            />
          </div>
        </div>

        {tab === "media" ? (
          mediaItems.length === 0 ? (
            <div className="ca-glass-card flex flex-col items-center gap-2 py-14 text-center">
              <ImageIcon className="size-10 text-[var(--ca-text-muted)]" />
              <p className="text-sm font-semibold">No shared media yet</p>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Photos and videos shared in your active chats will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {mediaItems.map((item) => {
                const src = item.image || item.imageUrl || item.video || item.videoUrl;
                const isVideo = Boolean(item.video || item.videoUrl);
                return (
                  <div
                    key={item._id || item.id}
                    className="ca-glass-card group relative aspect-square overflow-hidden"
                  >
                    {isVideo ? (
                      <video src={src} className="size-full object-cover" controls />
                    ) : (
                      <img src={src} alt="" className="size-full object-cover" loading="lazy" />
                    )}
                    <a
                      href={src}
                      target="_blank"
                      rel="noreferrer"
                      download
                      aria-label="Download media"
                      className="ca-glass-elevated absolute right-2 top-2 flex size-8 items-center justify-center rounded-full opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <DownloadIcon className="size-3.5" />
                    </a>
                  </div>
                );
              })}
            </div>
          )
        ) : tab === "links" ? (
          filteredLinks.length === 0 ? (
            <div className="ca-glass-card flex flex-col items-center gap-2 py-14 text-center">
              <LinkIcon className="size-10 text-[var(--ca-text-muted)]" />
              <p className="text-sm font-semibold">No shared links found</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ca-glass-card flex items-center justify-between gap-3 p-4 hover:bg-[var(--ca-glass-hover)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[var(--ca-accent-cyan)]">
                      {link.url}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[var(--ca-text-secondary)]">
                      {link.text}
                    </p>
                  </div>
                  <ExternalLinkIcon className="size-4 shrink-0 text-[var(--ca-text-muted)]" />
                </a>
              ))}
            </div>
          )
        ) : (
          <div className="ca-glass-card flex flex-col items-center gap-2 py-14 text-center">
            <FolderOpenIcon className="size-10 text-[var(--ca-text-muted)]" />
            <p className="text-sm font-semibold">No document files yet</p>
            <p className="text-xs text-[var(--ca-text-secondary)]">
              Media attachments are available in the Media tab.
            </p>
          </div>
        )}
      </div>
    </AppShell>
  );
}
