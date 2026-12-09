import { GuestParticipantItem } from "./GuestParticipantItem";

export function GuestParticipantList({ participants = [] }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        Participants ({participants.length})
      </p>
      {participants.length === 0 ? (
        <p className="py-2 text-xs text-muted">No active participants yet.</p>
      ) : (
        <div className="max-h-56 space-y-1.5 overflow-y-auto">
          {participants.map((p) => (
            <GuestParticipantItem key={p.id} participant={p} />
          ))}
        </div>
      )}
    </div>
  );
}
