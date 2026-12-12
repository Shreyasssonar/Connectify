import { VideoTrack } from "@livekit/components-react";
import { AudioLinesIcon, MicOffIcon, VideoOffIcon } from "lucide-react";

export function MeetingParticipantTile({ participant, cameraTrackRef, isLocal = false }) {
  const isGuest =
    participant?.attributes?.participantType === "GUEST" ||
    participant?.identity?.startsWith("guest:");
  const displayName = participant?.name || participant?.identity || "Participant";
  const hasVideo = Boolean(
    cameraTrackRef?.publication?.track && !cameraTrackRef?.publication?.isMuted,
  );
  const isMicMuted = !participant?.isMicrophoneEnabled;
  const isSpeaking = Boolean(participant?.isSpeaking);

  return (
    <div
      className={[
        "relative flex aspect-video items-center justify-center overflow-hidden rounded-[12px] bg-[var(--bg-surface-elevated)] transition-shadow duration-150",
        isSpeaking
          ? "nexus-active-speaker"
          : "border border-[var(--border-subtle)]",
      ].join(" ")}
    >
      {hasVideo ? (
        <VideoTrack trackRef={cameraTrackRef} className="size-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-[var(--accent-primary)]/20 text-xl font-bold text-[var(--accent-primary)]">
            {displayName[0]?.toUpperCase() || "P"}
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]">
            <VideoOffIcon className="size-3.5" /> Camera off
          </span>
        </div>
      )}

      {/* Nameplate Pill: bottom-left 8px inset, rgba(18,19,22,0.75) + blur(8px) */}
      <div className="nexus-nameplate absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-xs text-[var(--text-primary)]">
        <span className="truncate font-medium">
          {displayName} {isLocal ? "(You)" : ""}
        </span>
        {isGuest ? (
          <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-medium">
            Guest
          </span>
        ) : null}
        {isMicMuted ? (
          <MicOffIcon
            className="size-3.5 shrink-0 text-[var(--status-live)]"
            aria-label="Muted"
          />
        ) : isSpeaking ? (
          <AudioLinesIcon
            className="size-3.5 shrink-0 text-[var(--status-online)]"
            aria-label="Speaking"
          />
        ) : null}
      </div>
    </div>
  );
}
