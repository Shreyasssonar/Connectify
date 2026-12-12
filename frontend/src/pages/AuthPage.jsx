import { AuthActionPanel } from "../components/auth/AuthActionPanel";
import AuthHeader from "../components/auth/AuthHeader";
import { AuthHeroPanel } from "../components/auth/AuthHeroPanel";

function AuthPage() {
  return (
    <div className="ca-aurora-canvas box-border flex min-h-dvh flex-col p-3 text-[var(--ca-text-primary)] sm:p-5 md:p-8">
      <div className="ca-glass-panel mx-auto flex w-full max-w-6xl flex-1 flex-col overflow-hidden rounded-3xl">
        <AuthHeader />

        <main className="relative flex flex-1 flex-col overflow-hidden md:flex-row">
          <div className="order-2 flex flex-1 md:order-1">
            <AuthHeroPanel />
          </div>
          <div className="order-1 flex flex-1 md:order-2">
            <AuthActionPanel />
          </div>
        </main>
      </div>
    </div>
  );
}
export default AuthPage;
