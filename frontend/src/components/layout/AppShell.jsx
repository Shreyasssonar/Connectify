import { Avatar, Button } from "@heroui/react";
import { UserButton } from "@clerk/react";
import {
  BellIcon,
  BookmarkIcon,
  CalendarIcon,
  CalendarPlusIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CompassIcon,
  MenuIcon,
  MessageSquareIcon,
  MessageSquarePlusIcon,
  MoonIcon,
  PhoneCallIcon,
  PhoneIcon,
  SearchIcon,
  SettingsIcon,
  SunIcon,
  UsersIcon,
  UserCheckIcon,
  VideoIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router";
import { APP_NAME, AppLogo } from "../AppLogo";
import { useTheme } from "../../context/theme";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { useMeetingStore } from "../../store/useMeetingStore";
import { getInitials } from "../../hooks/useSelectedConversation";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { QuickActionModal } from "./QuickActionModal";
import { ScheduleMeetingModal } from "../meetings/ScheduleMeetingModal";

function NavItem({ item, collapsed, badge, onClick }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.to === "/"}
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        [
          "group relative flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-all",
          collapsed ? "justify-center px-2" : "",
          isActive
            ? "ca-btn-gradient text-white"
            : "text-[var(--ca-text-secondary)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]",
        ].join(" ")
      }
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.9} aria-hidden />
      {!collapsed ? <span className="flex-1 truncate">{item.label}</span> : null}
      {badge > 0 ? (
        <span
          className={[
            "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
            collapsed
              ? "absolute right-1.5 top-1 bg-[var(--ca-accent-primary)] text-white"
              : "bg-white/20 text-white",
          ].join(" ")}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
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
  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickActionMode, setQuickActionMode] = useState(null); // null | chat | audio | video

  const { theme, toggleTheme } = useTheme();
  const authUser = useAuthStore((state) => state.authUser);
  const conversations = useChatStore((state) => state.conversations);
  const setScheduleModalOpen = useMeetingStore((state) => state.setScheduleModalOpen);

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
    { to: "/", label: "Chats", icon: MessageSquareIcon, badge: totalUnread },
    { to: "/contacts", label: "Contacts", icon: UserCheckIcon },
    { to: "/calls", label: "Calls", icon: PhoneIcon },
    { to: "/meetings", label: "Meetings", icon: CalendarIcon },
    { to: "/groups", label: "Groups", icon: UsersIcon },
    { to: "/find-people", label: "Discover People", icon: CompassIcon },
  ];

  const secondaryNav = [
    { to: "/saved", label: "Saved Messages", icon: BookmarkIcon },
    { to: "/notifications", label: "Notifications", icon: BellIcon, badge: totalUnread },
    { to: "/settings", label: "Settings", icon: SettingsIcon },
  ];

  const quickActions = [
    { id: "chat", label: "New Chat", icon: MessageSquarePlusIcon, onClick: () => setQuickActionMode("chat") },
    { id: "audio", label: "Audio Call", icon: PhoneCallIcon, onClick: () => setQuickActionMode("audio") },
    { id: "video", label: "Video Call", icon: VideoIcon, onClick: () => setQuickActionMode("video") },
    { id: "meeting", label: "Schedule Meeting", icon: CalendarPlusIcon, onClick: () => setScheduleModalOpen(true) },
  ];

  const renderSidebarSections = (isCollapsed, onNavigate) => (
    <div className="ca-scroll flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
      <div className="space-y-1">
        {primaryNav.map((item) => (
          <NavItem
            key={item.to}
            item={item}
            collapsed={isCollapsed}
            badge={item.badge || 0}
            onClick={onNavigate}
          />
        ))}
      </div>

      {/* Quick Actions */}
      <div className="border-t border-[var(--ca-glass-border)] pt-3">
        {!isCollapsed ? (
          <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ca-text-muted)]">
            Quick Actions
          </p>
        ) : null}
        <div className={isCollapsed ? "space-y-1" : "grid grid-cols-2 gap-1.5"}>
          {quickActions.map(({ id, label, icon: Icon, onClick }) => (
            <button
              key={id}
              type="button"
              title={label}
              onClick={() => {
                onNavigate?.();
                onClick();
              }}
              className={[
                "flex items-center gap-1.5 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/55 text-[11px] font-medium text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]",
                isCollapsed ? "w-full justify-center p-2" : "px-2.5 py-2",
              ].join(" ")}
            >
              <Icon className="size-3.5 shrink-0 text-[var(--ca-accent-cyan)]" />
              {!isCollapsed ? <span className="truncate">{label}</span> : null}
            </button>
          ))}
        </div>
      </div>

      {/* Secondary Destinations */}
      <div className="space-y-1 border-t border-[var(--ca-glass-border)] pt-3">
        {secondaryNav.map((item) => (
          <NavItem
            key={item.to}
            item={item}
            collapsed={isCollapsed}
            badge={item.badge || 0}
            onClick={onNavigate}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="ca-aurora-canvas flex h-dvh w-full overflow-hidden text-[var(--ca-text-primary)]">
      {/* Desktop Glass Sidebar */}
      <aside
        className={[
          "ca-glass-panel z-20 hidden shrink-0 flex-col border-r border-[var(--ca-glass-border)] transition-all duration-200 md:flex",
          collapsed ? "w-[74px]" : "w-62",
        ].join(" ")}
      >
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--ca-glass-border)] px-3.5">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <AppLogo size={32} className="rounded-xl shadow-md" />
            {!collapsed ? (
              <span className="truncate text-base font-bold tracking-tight text-[var(--ca-text-primary)]">
                {APP_NAME}
              </span>
            ) : null}
          </Link>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onPress={() => setCollapsed((c) => !c)}
            className="text-[var(--ca-text-secondary)] hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
          >
            {collapsed ? (
              <ChevronRightIcon className="size-4" />
            ) : (
              <ChevronLeftIcon className="size-4" />
            )}
          </Button>
        </div>

        {renderSidebarSections(collapsed)}

        {/* User Profile Footer */}
        <div className="shrink-0 border-t border-[var(--ca-glass-border)] p-2.5">
          <div
            className={[
              "flex items-center gap-2.5 rounded-xl bg-[var(--ca-bg-deep)]/70 p-2",
              collapsed ? "justify-center" : "",
            ].join(" ")}
          >
            <Link to="/profile" className="relative shrink-0" title="View profile">
              <Avatar className="size-8">
                <Avatar.Image alt={authUser?.fullName || "User"} src={authUser?.profilePic} />
                <Avatar.Fallback className="bg-[var(--ca-accent-primary)]/25 text-xs font-semibold text-[var(--ca-text-primary)]">
                  {getInitials(authUser?.fullName || "U")}
                </Avatar.Fallback>
              </Avatar>
              <span
                className="absolute bottom-0 right-0 size-2.5 rounded-full bg-[var(--ca-success)] ring-2 ring-[var(--ca-bg-deep)]"
                aria-hidden
              />
            </Link>

            {!collapsed ? (
              <>
                <Link to="/profile" className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--ca-text-primary)]">
                    {authUser?.fullName || "Connectify User"}
                  </p>
                  <p className="truncate text-[10px] font-medium text-[var(--ca-success)]">
                    Online
                  </p>
                </Link>
                <UserButton appearance={{ elements: { avatarBox: "size-7" } }} />
              </>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileDrawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
          onClick={() => setMobileDrawerOpen(false)}
          aria-hidden
        />
      ) : null}

      {/* Mobile Slide-Over Drawer */}
      <aside
        className={[
          "ca-glass-elevated fixed inset-y-0 left-0 z-50 flex w-72 flex-col transition-transform duration-200 md:hidden",
          mobileDrawerOpen ? "translate-x-0" : "-translate-x-full",
        ].join(" ")}
        aria-label="Mobile navigation"
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--ca-glass-border)] px-4">
          <Link
            to="/"
            onClick={() => setMobileDrawerOpen(false)}
            className="flex items-center gap-2.5"
          >
            <AppLogo size={30} className="rounded-xl" />
            <span className="text-base font-bold tracking-tight">{APP_NAME}</span>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close menu"
            onPress={() => setMobileDrawerOpen(false)}
          >
            <XIcon className="size-5" />
          </Button>
        </div>

        {renderSidebarSections(false, () => setMobileDrawerOpen(false))}

        <div className="border-t border-[var(--ca-glass-border)] p-3">
          <Link
            to="/profile"
            onClick={() => setMobileDrawerOpen(false)}
            className="flex items-center gap-3 rounded-xl bg-[var(--ca-bg-deep)]/80 p-2.5"
          >
            <Avatar className="size-9">
              <Avatar.Image alt={authUser?.fullName || "User"} src={authUser?.profilePic} />
              <Avatar.Fallback>{getInitials(authUser?.fullName || "U")}</Avatar.Fallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{authUser?.fullName || "Profile"}</p>
              <p className="text-xs text-[var(--ca-success)]">Online</p>
            </div>
          </Link>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="ca-glass-panel z-10 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--ca-glass-border)] px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="Open navigation menu"
              onPress={() => setMobileDrawerOpen(true)}
              className="md:hidden"
            >
              <MenuIcon className="size-5" />
            </Button>
            {title ? (
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold tracking-tight sm:text-lg">{title}</h1>
                {description ? (
                  <p className="hidden truncate text-xs text-[var(--ca-text-secondary)] sm:block">
                    {description}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Global Search Trigger (Ctrl + K) */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open global search"
            className="ca-glass-input flex h-9 flex-1 max-w-sm items-center justify-between gap-2 rounded-xl px-3 text-xs text-[var(--ca-text-muted)] transition-colors hover:border-[var(--ca-glass-border-strong)] hover:text-[var(--ca-text-primary)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <SearchIcon className="size-3.5 shrink-0" />
              <span className="truncate">Search chats, people, messages...</span>
            </span>
            <kbd className="hidden shrink-0 rounded-md border border-[var(--ca-glass-border)] bg-[var(--ca-bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ca-text-secondary)] sm:inline-block">
              Ctrl+K
            </kbd>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            <Button
              variant="ghost"
              size="sm"
              isIconOnly
              aria-label="Toggle light or dark mode"
              onPress={toggleTheme}
              className="text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]"
            >
              {theme === "dark" ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
            </Button>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative inline-flex size-8 items-center justify-center rounded-xl text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)]"
            >
              <BellIcon className="size-4" />
              {totalUnread > 0 ? (
                <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[var(--ca-accent-primary)]" />
              ) : null}
            </Link>
            <Link
              to="/settings"
              aria-label="Settings"
              className="hidden size-8 items-center justify-center rounded-xl text-[var(--ca-text-secondary)] transition-colors hover:bg-[var(--ca-glass-hover)] hover:text-[var(--ca-text-primary)] sm:inline-flex"
            >
              <SettingsIcon className="size-4" />
            </Link>
          </div>
        </header>

        {fullBleed ? (
          <main className="flex min-h-0 flex-1 overflow-hidden">{children}</main>
        ) : (
          <main className="ca-scroll flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto w-full max-w-6xl">{children}</div>
          </main>
        )}

        {!hideMobileBottomNav ? (
          <nav
            aria-label="Mobile quick navigation"
            className="ca-glass-panel flex shrink-0 items-center justify-around border-t border-[var(--ca-glass-border)] px-1 py-1.5 md:hidden"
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
                      "relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium transition-colors",
                      isActive
                        ? "text-[var(--ca-accent-primary)]"
                        : "text-[var(--ca-text-muted)]",
                    ].join(" ")
                  }
                >
                  <Icon className="size-4.5" strokeWidth={2} />
                  <span>{item.label}</span>
                  {item.badge > 0 ? (
                    <span className="absolute right-1.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-[var(--ca-accent-primary)] text-[9px] font-bold text-white">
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
      {quickActionMode ? (
        <QuickActionModal mode={quickActionMode} onClose={() => setQuickActionMode(null)} />
      ) : null}
      <ScheduleMeetingModal />
    </div>
  );
}
