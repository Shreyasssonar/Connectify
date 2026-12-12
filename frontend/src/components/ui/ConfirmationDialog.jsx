import { Button } from "@heroui/react";
import { useEffect, useId, useRef } from "react";

export function ConfirmationDialog({
  isOpen,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  isLoading = false,
  onConfirm,
  onCancel,
}) {
  const titleId = useId();
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    cancelRef.current?.focus();
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !isLoading) {
        onCancel?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isLoading, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) onCancel?.();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-5 shadow-2xl">
        <h3 id={titleId} className="text-base font-semibold text-[var(--text-primary)]">
          {title}
        </h3>
        {description ? (
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <Button
            ref={cancelRef}
            variant="ghost"
            size="sm"
            isDisabled={isLoading}
            onPress={onCancel}
            className="rounded-[8px] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]"
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            size="sm"
            isDisabled={isLoading}
            onPress={onConfirm}
            className={[
              "rounded-[8px] text-xs font-semibold text-white",
              variant === "danger" ? "bg-[var(--status-live)]" : "ca-btn-gradient",
            ].join(" ")}
          >
            {isLoading ? "Processing..." : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
