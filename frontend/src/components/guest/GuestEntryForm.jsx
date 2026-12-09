import { Button } from "@heroui/react";
import { useState } from "react";

export function GuestEntryForm({ allowGuestEmail = true, isJoining = false, onSubmit }) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(true);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!displayName.trim() || !consent) return;
    onSubmit?.({
      displayName: displayName.trim(),
      email: allowGuestEmail ? email.trim() : "",
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-left">
      <div>
        <label className="mb-1 block text-xs font-medium">Display Name *</label>
        <input
          type="text"
          required
          maxLength={80}
          placeholder="Enter your name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent"
        />
      </div>

      {allowGuestEmail ? (
        <div>
          <label className="mb-1 block text-xs font-medium">Email (optional)</label>
          <input
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent"
          />
        </div>
      ) : null}

      <label className="flex items-start gap-2 text-xs text-muted">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5"
        />
        <span>I agree to participate respectfully under the host&apos;s meeting guidelines.</span>
      </label>

      <Button
        type="submit"
        variant="primary"
        fullWidth
        isDisabled={!displayName.trim() || !consent || isJoining}
      >
        {isJoining ? "Joining..." : "Continue as Guest"}
      </Button>
    </form>
  );
}
