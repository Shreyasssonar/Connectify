import { ClockIcon } from "lucide-react";

export function GuestSessionExpired() {
  return (
    <div className="space-y-3 text-center">
      <ClockIcon className="mx-auto size-10 text-amber-500" />
      <h2 className="text-lg font-bold">Session Expired</h2>
      <p className="text-sm text-muted">
        This meeting has ended or your guest session has expired.
      </p>
    </div>
  );
}
