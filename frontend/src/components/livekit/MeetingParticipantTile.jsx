import { VideoTrack } from "@livekit/components-react";
import { MicOffIcon, VideoOffIcon } from "lucide-react";

export function MeetingParticipantTile({ participant, cameraTrackRef, isLocal = false }) {
  const isGuest =
    participant?.attributes?.participantType === "GUEST" ||
    participant?.identity?.startsWith("guest:");
  const displayName = participant?.name || participant?.identity || "Participant";
  const hasVideo = Boolean(
    cameraTrackRef?.publication?.track && !cameraTrackRef?.publication?.isMuted,
  );
  const isMicMuted = !participant?.isMicrophoneEnabled;

  return (
    <div
      className={`relative flex aspect-video items-center justify-center overflow-hidden rounded-2xl border bg-zinc-900 ${
        participant?.isSpeaking ? "border-accent ring-2 ring-accent/50" : "border-white/10"
      }`}
    >
      {hasVideo ? (
        <VideoTrack trackRef={cameraTrackRef} className="size-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-accent/20 text-xl font-bold text-accent">
            {displayName[0]?.toUpperCase() || "P"}
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
            <VideoOffIcon className="size-3.5" /> Camera off
          </span>
        </div>
      )}

      <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 rounded-xl bg-black/60 px-2.5 py-1 text-xs text-white backdrop-blur-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">
            {displayName} {isLocal ? "(You)" : ""}
          </span>
          {isGuest ? (
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px]">Guest</span>
          ) : null}
        </div>
        {isMicMuted ? <MicOffIcon className="size-3.5 shrink-0 text-danger" aria-label="Muted" /> : null}
      </div>
    </div>
  );
}
