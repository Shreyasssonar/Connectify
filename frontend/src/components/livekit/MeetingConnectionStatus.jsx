import { ConnectionState } from "livekit-client";

const LABELS = {
  [ConnectionState.Connected]: { text: "Connected", cls: "bg-success/15 text-success" },
  [ConnectionState.Connecting]: { text: "Connecting...", cls: "bg-accent-soft text-accent" },
  [ConnectionState.Reconnecting]: {
    text: "Reconnecting...",
    cls: "bg-amber-500/15 text-amber-500",
  },
  [ConnectionState.Disconnected]: { text: "Disconnected", cls: "bg-danger/15 text-danger" },
};

export function MeetingConnectionStatus({ state }) {
  const info = LABELS[state] || LABELS[ConnectionState.Connecting];
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${info.cls}`}>
      {info.text}
    </span>
  );
}
