import { AppLogo } from "./AppLogo";

export default function PageLoader({ label = "Loading Connectify..." }) {
  return (
    <div className="ca-aurora-canvas flex min-h-dvh flex-col items-center justify-center p-6 text-[var(--ca-text-primary)]">
      <div className="ca-glass-card flex flex-col items-center gap-4 px-8 py-7">
        <div className="relative flex items-center justify-center">
          <span
            className="absolute -inset-2 animate-ping rounded-2xl bg-[var(--ca-accent-primary)]/20"
            aria-hidden
          />
          <AppLogo size={48} className="relative rounded-2xl shadow-lg" />
        </div>
        <div className="flex items-center gap-2.5">
          <span
            className="size-2 animate-bounce rounded-full bg-[var(--ca-accent-primary)]"
            style={{ animationDelay: "0ms" }}
          />
          <span
            className="size-2 animate-bounce rounded-full bg-[var(--ca-accent-blue)]"
            style={{ animationDelay: "150ms" }}
          />
          <span
            className="size-2 animate-bounce rounded-full bg-[var(--ca-accent-cyan)]"
            style={{ animationDelay: "300ms" }}
          />
        </div>
        <p className="text-xs font-medium tracking-wide text-[var(--ca-text-secondary)]">
          {label}
        </p>
      </div>
    </div>
  );
}
