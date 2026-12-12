import {
  FolderOpenIcon,
  MessageSquareIcon,
  PhoneCallIcon,
  UsersIcon,
  VideoIcon,
} from "lucide-react";
import { APP_NAME } from "../AppLogo";

const FEATURES = [
  { icon: MessageSquareIcon, label: "Real-time Chat & Reactions" },
  { icon: PhoneCallIcon, label: "HD Audio & Video Calls" },
  { icon: UsersIcon, label: "Group Conversations" },
  { icon: VideoIcon, label: "Instant & Scheduled Meetings" },
  { icon: FolderOpenIcon, label: "Media & File Sharing" },
];

export function AuthHeroPanel() {
  return (
    <section className="relative flex shrink-0 flex-col justify-between overflow-hidden border-b border-[var(--ca-glass-border)] bg-[var(--ca-bg-secondary)]/55 p-6 md:w-[46%] md:border-b-0 md:border-r md:p-10">
      <div className="relative z-1 space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--ca-glass-border)] bg-[var(--ca-glass-bg)] px-3 py-1 text-xs font-medium text-[var(--ca-accent-cyan)]">
          <span className="size-1.5 rounded-full bg-[var(--ca-accent-cyan)]" aria-hidden />
          Midnight Aurora Workspace
        </div>

        <div className="space-y-3">
          <h1 className="text-balance text-2xl font-bold tracking-tight text-[var(--ca-text-primary)] sm:text-3xl">
            All-in-one communication for modern teams.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-[var(--ca-text-secondary)]">
            A fast, secure, and unified platform to chat, call, meet, and collaborate across
            devices with {APP_NAME}.
          </p>
        </div>

        <ul className="grid grid-cols-1 gap-2.5 pt-2">
          {FEATURES.map(({ icon: Icon, label }) => (
            <li
              key={label}
              className="flex items-center gap-3 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-glass-bg)] px-3.5 py-2.5 text-sm text-[var(--ca-text-primary)]"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ca-accent-primary)]/20 text-[var(--ca-accent-secondary)]">
                <Icon className="size-4" strokeWidth={2} aria-hidden />
              </span>
              <span className="font-medium">{label}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="relative z-1 mt-8 text-xs font-medium text-[var(--ca-text-muted)]">
        End-to-end session protection · Encrypted in transit
      </p>
    </section>
  );
}
