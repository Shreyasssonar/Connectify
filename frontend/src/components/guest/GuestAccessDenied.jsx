import { ShieldAlertIcon } from "lucide-react";

export function GuestAccessDenied({ reason = "DENIED" }) {
  const message =
    reason === "BLOCKED"
      ? "You have been blocked from rejoining this meeting by the host."
      : reason === "REMOVED"
        ? "You were removed from this meeting by the host."
        : "Your request to join this meeting was declined by the host.";

  return (
    <div className="space-y-3 text-center">
      <ShieldAlertIcon className="mx-auto size-10 text-danger" />
      <h2 className="text-lg font-bold">Access Denied</h2>
      <p className="text-sm text-muted">{message}</p>
    </div>
  );
}
