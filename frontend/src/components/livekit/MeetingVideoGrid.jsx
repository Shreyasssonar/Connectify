import { useLocalParticipant, useParticipants, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { MeetingParticipantTile } from "./MeetingParticipantTile";

export function MeetingVideoGrid() {
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const cameraTracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: false }], {
    onlySubscribed: false,
  });

  const trackByIdentity = new Map(
    cameraTracks.map((tr) => [tr.participant?.identity, tr]),
  );

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-5">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {participants.map((p) => (
          <MeetingParticipantTile
            key={p.identity}
            participant={p}
            cameraTrackRef={trackByIdentity.get(p.identity)}
            isLocal={p.identity === localParticipant?.identity}
          />
        ))}
      </div>
    </div>
  );
}
