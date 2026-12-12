import { useClerk } from "@clerk/react";
import { Avatar, Button } from "@heroui/react";
import { Edit3Icon, MailIcon, ShieldCheckIcon, UserIcon } from "lucide-react";
import { AppShell } from "../components/layout/AppShell";
import { StatusBadge } from "../components/ui/StatusBadge";
import { getInitials } from "../hooks/useSelectedConversation";
import { useAuthStore } from "../store/useAuthStore";

export default function ProfilePage() {
  const authUser = useAuthStore((state) => state.authUser);
  const clerk = useClerk();

  return (
    <AppShell
      title="Profile"
      description="Manage your Connectify identity and account details."
    >
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="ca-glass-card flex flex-col items-center gap-4 p-8 text-center sm:flex-row sm:text-left">
          <Avatar className="size-24 shrink-0 ring-4 ring-[var(--ca-glass-border-strong)]">
            <Avatar.Image alt={authUser?.fullName || "Profile"} src={authUser?.profilePic} />
            <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/25 text-2xl font-bold">
              {getInitials(authUser?.fullName || "U")}
            </Avatar.Fallback>
          </Avatar>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h2 className="text-2xl font-bold tracking-tight">
                {authUser?.fullName || "Connectify User"}
              </h2>
              <StatusBadge variant="online" />
            </div>
            {authUser?.username ? (
              <p className="text-sm text-[var(--ca-accent-cyan)]">@{authUser.username}</p>
            ) : null}
            <p className="text-xs text-[var(--ca-text-secondary)]">
              {authUser?.bio || "Available on Connectify for chats, calls, and meetings."}
            </p>
          </div>

          <Button
            variant="primary"
            size="sm"
            className="ca-btn-gradient shrink-0 rounded-xl text-xs font-semibold"
            onPress={() => clerk.openUserProfile()}
          >
            <Edit3Icon className="size-3.5" />
            Edit Profile
          </Button>
        </div>

        <div className="ca-glass-card space-y-3 p-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
            Account Details
          </h3>

          <div className="flex items-center justify-between rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 px-4 py-3">
            <span className="flex items-center gap-2 text-xs text-[var(--ca-text-secondary)]">
              <UserIcon className="size-4" /> Display Name
            </span>
            <span className="text-sm font-medium">{authUser?.fullName || "—"}</span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 px-4 py-3">
            <span className="flex items-center gap-2 text-xs text-[var(--ca-text-secondary)]">
              <MailIcon className="size-4" /> Email
            </span>
            <span className="text-sm font-medium">{authUser?.email || "—"}</span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 px-4 py-3">
            <span className="flex items-center gap-2 text-xs text-[var(--ca-text-secondary)]">
              <ShieldCheckIcon className="size-4 text-[var(--ca-success)]" /> Authentication
            </span>
            <span className="text-xs font-semibold text-[var(--ca-success)]">
              Clerk Verified Session
            </span>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
