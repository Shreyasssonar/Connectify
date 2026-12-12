import { Avatar } from "@heroui/react";
import {
  BellIcon,
  BookmarkIcon,
  CalendarIcon,
  CompassIcon,
  HashIcon,
  MessageSquareIcon,
  PhoneIcon,
  SearchIcon,
  SettingsIcon,
  UserCheckIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router";
import { APP_NAME, AppLogo } from "../AppLogo";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { getInitials } from "../../hooks/useSelectedConversation";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { ScheduleMeetingModal } from "../meetings/ScheduleMeetingModal";

function RailItem({ item, badge = 0 }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === "/"}
      title={item.label}
      aria-label={item.label}
      className={({ isActive }) =>
        [
          "group relative flex w-full flex-col items-center gap-1 py-1 text-[10px] font-medium transition-colors duration-150",
          isActive
            ? "text-[var(--text-primary)]"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
        ].join(" ")
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? (
            <span
              className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-[var(--accent-primary)]"
              aria-hidden
            />
          ) : null}
          <span
            className={[
              "relative flex size-9 items-center justify-center rounded-[8px] transition-colors duration-150",
              isActive
                ? "bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                : "text-[var(--text-secondary)] group-hover:bg-[var(--bg-surface-hover)] group-hover:text-[var(--text-primary)]",
            ].join(" ")}
          >
            <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden />
            {badge > 0 ? (
              <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 py-0.5 text-[9px] font-bold leading-none text-white">
                {badge > 99 ? "99+" : badge}
              </span>
            ) : null}
          </span>
          <span className="max-w-[56px] truncate leading-none">{item.shortLabel || item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function AppShell({
  title,
  description,
  headerActions,
  fullBleed = false,
  hideMobileBottomNav = false,
  children,
}) {
  const [searchOpen, setSearchOpen] = useState(false);

  const authUser = useAuthStore((state) => state.authUser);
  const conversations = useChatStore((state) => state.conversations);

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const primaryNav = [
    { to: "/", label: "Chats", shortLabel: "Chats", icon: MessageSquareIcon, badge: totalUnread },
    { to: "/contacts", label: "Contacts", shortLabel: "Contacts", icon: UserCheckIcon },
    { to: "/groups", label: "Channels", shortLabel: "Channels", icon: HashIcon },
    { to: "/calls", label: "Calls", shortLabel: "Calls", icon: PhoneIcon },
    { to: "/meetings", label: "Meetings", shortLabel: "Meetings", icon: CalendarIcon },
    { to: "/find-people", label: "Discover", shortLabel: "Discover", icon: CompassIcon },
  ];

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[var(--bg-app-shell)] text-[var(--text-primary)]">
      {/* Zone 1 — Global Navigation Rail (64px fixed) */}
      <aside
        aria-label="Global navigation rail"
        className="z-20 hidden w-16 shrink-0 flex-col items-center border-r border-[var(--border-subtle)] bg-[var(--bg-app-shell)] py-2.5 md:flex"
      >
        {/* Top App Logo */}
        <Link
          to="/"
          title={APP_NAME}
          className="mb-3 flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366F1] to-[#A855F7] p-0.5 shadow-sm transition-transform duration-150 hover:scale-105"
        >
          <AppLogo size={36} className="rounded-[10px]" />
        </Link>

        {/* Center Module Icons */}
        <nav className="ca-scroll flex w-full flex-1 flex-col items-center gap-1 overflow-y-auto px-1 py-1">
          {primaryNav.map((item) => (
            <RailItem key={item.to} item={item} badge={item.badge || 0} />
          ))}

          <div className="my-1.5 h-px w-8 bg-[var(--border-subtle)]" aria-hidden />

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Search (Ctrl+K)"
            aria-label="Global search"
            className="flex size-9 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <SearchIcon className="size-[18px]" strokeWidth={1.9} />
          </button>

          <NavLink
            to="/saved"
            title="Saved Messages"
            aria-label="Saved Messages"
            className={({ isActive }) =>
              [
                "flex size-9 items-center justify-center rounded-[8px] transition-colors duration-150",
                isActive
                  ? "bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")
            }
          >
            <BookmarkIcon className="size-[18px]" strokeWidth={1.9} />
          </NavLink>
        </nav>

        {/* Bottom Pinned: Notifications, Theme, User Avatar, Settings */}
        <div className="mt-2 flex w-full flex-col items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
          <NavLink
            to="/notifications"
            title="Notifications"
            aria-label="Notifications"
            className={({ isActive }) =>
              [
                "relative flex size-9 items-center justify-center rounded-[8px] transition-colors duration-150",
                isActive
                  ? "bg-[var(--bg-surface-elevated)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")
            }
          >
            <BellIcon className="size-[18px]" strokeWidth={1.9} />
            {totalUnread > 0 ? (
              <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[var(--accent-primary)]" />
            ) : null}
          </NavLink>

          <Link
            to="/profile"
            title={authUser?.fullName || "Profile"}
            className="relative flex size-9 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105"
          >
            <Avatar className="size-8 ring-1 ring-[var(--border-subtle)]">
              <Avatar.Image alt={authUser?.fullName || "User"} src={authUser?.profilePic} />
              <Avatar.Fallback className="bg-[var(--accent-primary)]/25 text-xs font-semibold text-[var(--text-primary)]">
                {getInitials(authUser?.fullName || "U")}
              </Avatar.Fallback>
            </Avatar>
            <span
              className="absolute bottom-0 right-0 size-2.5 rounded-full bg-[var(--status-online)] ring-2 ring-[var(--bg-app-shell)]"
              aria-hidden
            />
          </Link>

          <NavLink
            to="/settings"
            title="Settings"
            aria-label="Settings"
            className={({ isActive }) =>
              [
                "flex size-9 items-center justify-center rounded-[8px] transition-colors duration-150",
                isActive
                  ? "bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] ring-1 ring-[var(--border-subtle)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")
            }
          >
            <SettingsIcon className="size-[18px]" strokeWidth={1.9} />
          </NavLink>
        </div>
      </aside>

      {/* Main Content Area (Zones 2-4) */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
        {/* Top Header (56px): always shown on non-fullBleed pages, and on mobile for fullBleed */}
        <header
          className={[
            "z-10 h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4",
            fullBleed ? "flex md:hidden" : "flex",
          ].join(" ")}
        >
          {title ? (
            <div className="min-w-0 shrink-0 sm:max-w-[220px]">
              <h1 className="truncate text-base font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                {title}
              </h1>
              {description ? (
                <p className="hidden truncate text-xs text-[var(--text-secondary)] sm:block">
                  {description}
                </p>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open global search"
            className="flex h-9 min-w-0 max-w-sm flex-1 items-center justify-between gap-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-3 text-[13px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <SearchIcon className="size-3.5 shrink-0" />
              <span className="truncate">Search messages, people...</span>
            </span>
            <kbd className="hidden shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] sm:inline-block">
              Ctrl+K
            </kbd>
          </button>

          {headerActions ? (
            <div className="flex shrink-0 items-center gap-1.5">{headerActions}</div>
          ) : null}
        </header>

        {fullBleed ? (
          <main className="flex min-h-0 flex-1 overflow-hidden bg-[var(--bg-canvas)]">{children}</main>
        ) : (
          <main className="ca-scroll flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-5 sm:p-6">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        )}

        {/* Mobile Bottom Navigation Bar (56px) */}
        {!hideMobileBottomNav ? (
          <nav
            aria-label="Mobile quick navigation"
            className="flex h-14 shrink-0 items-center justify-around border-t border-[var(--border-subtle)] bg-[var(--bg-app-shell)] px-1 md:hidden"
          >
            {[
              { to: "/", label: "Chats", icon: MessageSquareIcon, badge: totalUnread },
              { to: "/contacts", label: "Contacts", icon: UserCheckIcon },
              { to: "/calls", label: "Calls", icon: PhoneIcon },
              { to: "/meetings", label: "Meetings", icon: CalendarIcon },
              { to: "/settings", label: "Settings", icon: SettingsIcon },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/"}
                  className={({ isActive }) =>
                    [
                      "relative flex flex-col items-center gap-0.5 rounded-[8px] px-3 py-1 text-[10px] font-medium transition-colors duration-150",
                      isActive
                        ? "text-[var(--accent-primary)]"
                        : "text-[var(--text-muted)]",
                    ].join(" ")
                  }
                >
                  <Icon className="size-4.5" strokeWidth={2} />
                  <span>{item.label}</span>
                  {item.badge > 0 ? (
                    <span className="absolute right-1.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[9px] font-bold text-white">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>
        ) : null}
      </div>

      {searchOpen ? <GlobalSearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} /> : null}
      <ScheduleMeetingModal />
    </div>
  );
}
