import { MessageSquareIcon, MicIcon, MonitorUpIcon, VideoIcon } from "lucide-react";

export function GuestPermissionStatus({ permissions = {} }) {
  const items = [
    { label: "Chat", allowed: permissions.canChat, icon: MessageSquareIcon },
    { label: "Mic", allowed: permissions.canUseMicrophone, icon: MicIcon },
    { label: "Camera", allowed: permissions.canUseCamera, icon: VideoIcon },
    { label: "Screen Share", allowed: permissions.canShareScreen, icon: MonitorUpIcon },
  ];

  return (
    <div className="rounded-xl border border-border bg-background/70 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
        Configured Guest Permissions (Enforced by Media Layer in Phase 8)
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <span
              key={item.label}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                item.allowed
                  ? "bg-success/15 text-success"
                  : "bg-surface text-muted line-through"
              }`}
            >
              <Icon className="size-3.5" />
              {item.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}
