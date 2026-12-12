import { useClerk } from "@clerk/react";
import { Button } from "@heroui/react";
import {
  ArrowLeftIcon,
  BellIcon,
  CheckIcon,
  GlobeIcon,
  HelpCircleIcon,
  LaptopIcon,
  PaletteIcon,
  ShieldIcon,
  UserIcon,
} from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { AppShell } from "../components/layout/AppShell";
import { ThemePresetPicker } from "../components/ThemePresetPicker";
import { WallpaperPicker } from "../components/WallpaperPicker";
import { useTheme } from "../context/theme";
import { APP_THEMES } from "../data/herouiThemePresets";
import { useAuthStore } from "../store/useAuthStore";

const SECTIONS = [
  { id: "appearance", label: "Appearance", icon: PaletteIcon },
  { id: "account", label: "My Account", icon: UserIcon },
  { id: "notifications", label: "Notifications", icon: BellIcon },
  { id: "privacy", label: "Privacy & Security", icon: ShieldIcon },
  { id: "devices", label: "Devices", icon: LaptopIcon },
  { id: "language", label: "Language", icon: GlobeIcon },
  { id: "help", label: "Help & Support", icon: HelpCircleIcon },
];

export default function SettingsPage() {
  const [section, setSection] = useState("appearance");
  const [mobileSectionOpen, setMobileSectionOpen] = useState(false);
  const { appTheme, setAppTheme } = useTheme();
  const authUser = useAuthStore((state) => state.authUser);
  const clerk = useClerk();

  const handleSelectSection = (id) => {
    setSection(id);
    setMobileSectionOpen(true);
  };

  const handleThemeChange = (themeId, themeName) => {
    setAppTheme(themeId);
    toast.success(`Theme updated to ${themeName}`);
  };

  return (
    <AppShell
      title="Settings"
      description="Customize your Connectify theme, account, privacy, and notifications."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
        {/* Settings Navigation: category list on mobile, sidebar on md+ */}
        <aside
          className={`ca-glass-card h-fit space-y-1 p-2.5 ${
            mobileSectionOpen ? "hidden md:block" : "block"
          }`}
        >
          {SECTIONS.map(({ id, label, icon: Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectSection(id)}
                className={[
                  "flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2.5 text-left text-xs font-semibold transition-colors duration-150",
                  active
                    ? "bg-[var(--accent-primary)] text-white"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                <Icon className="size-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </aside>

        {/* Settings Content */}
        <section
          className={`ca-glass-card p-5 sm:p-6 md:col-span-3 ${
            mobileSectionOpen ? "block" : "hidden md:block"
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileSectionOpen(false)}
            className="mb-4 inline-flex items-center gap-1.5 rounded-[8px] px-2 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] md:hidden"
          >
            <ArrowLeftIcon className="size-3.5" />
            Back to Settings
          </button>
          {section === "appearance" ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold">Appearance</h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Choose your Connectify theme. Changes are saved and applied immediately.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {APP_THEMES.map((t) => {
                  const selected = appTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleThemeChange(t.id, t.name)}
                      aria-pressed={selected}
                      className={[
                        "group relative flex flex-col overflow-hidden rounded-2xl border p-3 text-left transition-all",
                        selected
                          ? "border-[var(--ca-accent-primary)] bg-[var(--ca-glass-hover)] ring-2 ring-[var(--ca-accent-primary)]/40"
                          : "border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/50 hover:border-[var(--ca-glass-border-strong)]",
                      ].join(" ")}
                    >
                      {/* Mini UI Preview */}
                      <div
                        className="relative mb-3 h-24 w-full overflow-hidden rounded-xl border border-white/10 p-2"
                        style={{ background: t.preview.bg }}
                      >
                        <div className="flex h-full gap-1.5">
                          <div
                            className="w-6 rounded-md opacity-80"
                            style={{ background: t.preview.surface }}
                          />
                          <div className="flex flex-1 flex-col gap-1.5">
                            <div
                              className="h-4 w-3/4 rounded-md"
                              style={{ background: t.preview.surface }}
                            />
                            <div
                              className="ml-auto h-4 w-2/3 rounded-md"
                              style={{ background: t.preview.accent }}
                            />
                            <div
                              className="h-3 w-1/2 rounded-md opacity-70"
                              style={{ background: t.preview.secondary }}
                            />
                          </div>
                        </div>
                        {selected ? (
                          <span className="ca-btn-gradient absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full text-white">
                            <CheckIcon className="size-3" strokeWidth={3} />
                          </span>
                        ) : null}
                      </div>

                      <p className="text-sm font-semibold text-[var(--ca-text-primary)]">
                        {t.name}
                      </p>
                      <p className="text-[11px] text-[var(--ca-text-muted)]">{t.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-4 border-t border-[var(--ca-glass-border)] pt-5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--ca-text-secondary)]">
                    Accent Color:
                  </span>
                  <ThemePresetPicker />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--ca-text-secondary)]">
                    Backdrop:
                  </span>
                  <WallpaperPicker />
                </div>
              </div>
            </div>
          ) : section === "account" ? (
            <div className="space-y-4">
              <h2 className="text-lg font-bold">My Account</h2>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Signed in as <span className="font-semibold text-[var(--ca-text-primary)]">{authUser?.fullName}</span> ({authUser?.email}).
              </p>
              <Button
                variant="primary"
                size="sm"
                className="ca-btn-gradient rounded-xl text-xs font-semibold"
                onPress={() => clerk.openUserProfile()}
              >
                Manage Account in Clerk
              </Button>
            </div>
          ) : section === "notifications" ? (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Notifications</h2>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Real-time message alerts and incoming call ringtones are enabled for active sessions.
              </p>
            </div>
          ) : section === "privacy" ? (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Privacy & Security</h2>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Your sessions are protected by Clerk authentication and encrypted transport (TLS / WebRTC DTLS).
              </p>
            </div>
          ) : section === "devices" ? (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Devices</h2>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Active web browser session connected via Socket.IO real-time presence.
              </p>
            </div>
          ) : section === "language" ? (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Language</h2>
              <p className="text-xs text-[var(--ca-text-secondary)]">English (Default)</p>
            </div>
          ) : (
            <div className="space-y-3">
              <h2 className="text-lg font-bold">Help & Support</h2>
              <p className="text-xs text-[var(--ca-text-secondary)]">
                Connectify — Complete Communication Platform.
              </p>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
