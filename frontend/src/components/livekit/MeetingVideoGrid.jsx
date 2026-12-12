import { VideoTrack, useLocalParticipant, useParticipants, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { MonitorUpIcon } from "lucide-react";
import { MeetingParticipantTile } from "./MeetingParticipantTile";

export function MeetingVideoGrid() {
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: false },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  const screenShareTrack = tracks.find(
    (tr) => tr.source === Track.Source.ScreenShare && tr.publication?.track,
  );

  const cameraTrackByIdentity = new Map(
    tracks
      .filter((tr) => tr.source === Track.Source.Camera)
      .map((tr) => [tr.participant?.identity, tr]),
  );

  if (screenShareTrack) {
    const sharerName =
      screenShareTrack.participant?.name ||
      screenShareTrack.participant?.identity ||
      "Participant";

    return (
      <div className="flex flex-1 flex-col gap-3 overflow-hidden p-4 pb-24 lg:flex-row">
        <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--border-active)]/40 bg-black">
          <VideoTrack trackRef={screenShareTrack} className="size-full object-contain" />
          <div className="nexus-nameplate absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-xs font-medium text-[var(--text-primary)]">
            <MonitorUpIcon className="size-3.5 text-[var(--accent-primary)]" />
            <span>Shared by {sharerName}</span>
          </div>
        </div>

        <div className="flex gap-3 overflow-x-auto lg:w-64 lg:flex-col lg:overflow-y-auto">
          {participants.map((p) => (
            <div key={p.identity} className="w-44 shrink-0 lg:w-full">
              <MeetingParticipantTile
                participant={p}
                cameraTrackRef={cameraTrackByIdentity.get(p.identity)}
                isLocal={p.identity === localParticipant?.identity}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="ca-scroll flex-1 overflow-y-auto p-4 pb-24 sm:p-6 sm:pb-24">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {participants.map((p) => (
          <MeetingParticipantTile
            key={p.identity}
            participant={p}
            cameraTrackRef={cameraTrackByIdentity.get(p.identity)}
            isLocal={p.identity === localParticipant?.identity}
          />
        ))}
      </div>
    </div>
  );
}
