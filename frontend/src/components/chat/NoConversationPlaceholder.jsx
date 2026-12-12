import { MessageCircleIcon } from "lucide-react";

export function NoConversationPlaceholder() {
  return (
    <div className="flex min-h-60 flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <div
        className="ca-glass-card flex size-20 items-center justify-center rounded-3xl"
        aria-hidden
      >
        <MessageCircleIcon className="size-9 text-[var(--ca-accent-secondary)]" strokeWidth={1.5} />
      </div>
      <div className="max-w-xs space-y-1.5">
        <h2 className="text-base font-semibold tracking-tight text-[var(--ca-text-primary)]">
          Select a conversation
        </h2>
        <p className="text-xs leading-relaxed text-[var(--ca-text-secondary)]">
          Choose a chat or group from the list to view messages, share media, or start a call.
        </p>
      </div>
    </div>
  );
}
