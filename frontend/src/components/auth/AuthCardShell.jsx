export function AuthCardShell({ children }) {
  return (
    <div className="relative z-10 mx-auto w-full max-w-md">
      <div className="ca-glass-elevated relative overflow-hidden rounded-3xl p-7 sm:p-9">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-20 -top-20 size-52 rounded-full bg-[var(--ca-accent-primary)]/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 -left-20 size-52 rounded-full bg-[var(--ca-accent-cyan)]/15 blur-3xl"
        />
        <div className="relative z-10">{children}</div>
      </div>
    </div>
  );
}
