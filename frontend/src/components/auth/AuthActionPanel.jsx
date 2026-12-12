import { useClerk } from "@clerk/react";
import { Button } from "@heroui/react";
import { ArrowRightIcon, ShieldCheckIcon, SparklesIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";
import { APP_NAME, AppLogo } from "../AppLogo";
import { AuthCardShell } from "./AuthCardShell";

const AFTER_AUTH = "/";

export function AuthActionPanel() {
  const clerk = useClerk();
  const [mode, setMode] = useState("login"); // login | register

  const handleAuth = () => {
    if (mode === "register") {
      clerk.openSignUp({ fallbackRedirectUrl: AFTER_AUTH, forceRedirectUrl: AFTER_AUTH });
    } else {
      clerk.openSignIn({ fallbackRedirectUrl: AFTER_AUTH, forceRedirectUrl: AFTER_AUTH });
    }
  };

  return (
    <section className="relative flex flex-1 flex-col items-stretch justify-center overflow-hidden px-5 py-10 sm:px-10 md:px-12">
      <AuthCardShell>
        <div className="mb-6 flex flex-col items-center text-center">
          <AppLogo size={52} className="mb-4 rounded-2xl shadow-lg" alt="" />
          <div className="mb-1 flex items-center gap-1.5 text-[var(--ca-accent-cyan)]">
            <SparklesIcon className="size-3.5" strokeWidth={2} aria-hidden />
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
              Welcome to {APP_NAME}
            </span>
          </div>
          <h2 className="text-xl font-bold text-[var(--ca-text-primary)]">
            {mode === "login" ? "Sign in to your workspace" : "Create your account"}
          </h2>
          <p className="mt-1 text-xs text-[var(--ca-text-secondary)]">
            {mode === "login"
              ? "Continue with Clerk authentication to access your chats and meetings."
              : "Get started in seconds with secure Clerk onboarding."}
          </p>
        </div>

        {/* Login / Register Switcher */}
        <div className="mb-6 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/80 p-1">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={[
              "rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "login"
                ? "ca-btn-gradient text-white"
                : "text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]",
            ].join(" ")}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={[
              "rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "register"
                ? "ca-btn-gradient text-white"
                : "text-[var(--ca-text-secondary)] hover:text-[var(--ca-text-primary)]",
            ].join(" ")}
          >
            Register
          </button>
        </div>

        <Button
          fullWidth
          size="lg"
          variant="primary"
          className="ca-btn-gradient group h-12 rounded-xl text-sm font-semibold"
          onPress={handleAuth}
        >
          <span className="flex items-center justify-center gap-2">
            {mode === "login" ? "Continue to Login" : "Create Account"}
            {mode === "login" ? (
              <ArrowRightIcon
                className="size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            ) : (
              <UserPlusIcon className="size-4" aria-hidden />
            )}
          </span>
        </Button>

        <div className="mt-7 flex items-center justify-center gap-2 border-t border-[var(--ca-glass-border)] pt-5 text-[11px] text-[var(--ca-text-muted)]">
          <ShieldCheckIcon
            className="size-3.5 shrink-0 text-[var(--ca-success)]"
            strokeWidth={2}
            aria-hidden
          />
          <span>Protected session · Clerk Auth & TLS encryption</span>
        </div>
      </AuthCardShell>
    </section>
  );
}
