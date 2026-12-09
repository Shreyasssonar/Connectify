import { Button } from "@heroui/react";

export function MeetingLeaveConfirmation({ isOpen, onConfirm, onCancel }) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Leave meeting confirmation"
    >
      <div className="w-full max-w-sm rounded-2xl border border-border bg-background p-5 text-center shadow-2xl">
        <h2 className="text-base font-bold">Leave Meeting?</h2>
        <p className="mt-1 text-xs text-muted">
          Your camera and microphone will be disconnected.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="ghost" size="sm" onPress={onCancel}>
            Stay
          </Button>
          <Button variant="danger" size="sm" onPress={onConfirm}>
            Leave Meeting
          </Button>
        </div>
      </div>
    </div>
  );
}
