import { APP_NAME, AppLogo } from "../AppLogo";
import { ThemeToggle } from "../ThemeToggle";

function AuthHeader() {
  return (
    <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ca-glass-border)] bg-[var(--ca-bg-deep)]/70 px-4 py-3 backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-3">
        <AppLogo size={34} className="rounded-xl shadow-md" alt="" />
        <div>
          <p className="truncate text-base font-bold tracking-tight text-[var(--ca-text-primary)]">
            {APP_NAME}
          </p>
          <p className="truncate text-xs text-[var(--ca-text-secondary)]">
            Complete Communication Platform
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <ThemeToggle />
      </div>
    </header>
  );
}
export default AuthHeader;
