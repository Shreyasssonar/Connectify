import { Button } from "@heroui/react";
import { useState } from "react";

const MAX_DISPLAY_NAME_LENGTH = 80;

export function GuestEntryForm({ isJoining = false, onSubmit }) {
  const [displayName, setDisplayName] = useState("");
  const [validationError, setValidationError] = useState("");

  const handleChange = (e) => {
    const nextValue = e.target.value;
    setDisplayName(nextValue);
    if (validationError && nextValue.trim()) {
      setValidationError("");
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setValidationError("Please enter your display name.");
      return;
    }
    if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
      setValidationError(`Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or less.`);
      return;
    }
    setValidationError("");
    onSubmit?.({ displayName: trimmed });
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3 text-left">
      <div>
        <label htmlFor="guest-display-name" className="mb-1.5 block text-xs font-medium">
          Your display name
        </label>
        <input
          id="guest-display-name"
          type="text"
          maxLength={MAX_DISPLAY_NAME_LENGTH}
          placeholder="Enter your name"
          value={displayName}
          onChange={handleChange}
          aria-invalid={Boolean(validationError)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-accent"
        />
        {validationError ? (
          <p className="mt-1.5 text-xs text-danger" role="alert">
            {validationError}
          </p>
        ) : null}
      </div>

      <Button type="submit" variant="primary" fullWidth isDisabled={isJoining}>
        {isJoining ? "Joining..." : "Continue to Meeting"}
      </Button>
    </form>
  );
}
