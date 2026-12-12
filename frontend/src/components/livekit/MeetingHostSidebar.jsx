import { Button } from "@heroui/react";
import { useParticipants } from "@livekit/components-react";
import { LockIcon, MicOffIcon, ShieldIcon, UnlockIcon, UserXIcon, VideoOffIcon, XIcon } from "lucide-react";
import { useLiveKitMeetingStore } from "../../store/useLiveKitMeetingStore";
import { useMeetingStore } from "../../store/useMeetingStore";
import { GuestAdmissionControls } from "../guest/GuestAdmissionControls";

export function MeetingHostSidebar({
  meetingId = "",
  isModerator = false,
  isHost = false,
  onMeetingEnded,
}) {
  const participants = useParticipants();
  const activeSidebar = useLiveKitMeetingStore((state) => state.activeSidebar);
  const setActiveSidebar = useLiveKitMeetingStore((state) => state.setActiveSidebar);
  const isLocked = useLiveKitMeetingStore((state) => state.isLocked);
  const meetingSettings = useLiveKitMeetingStore((state) => state.meetingSettings);
  const muteParticipant = useLiveKitMeetingStore((state) => state.muteParticipant);
  const disconnectParticipant = useLiveKitMeetingStore((state) => state.disconnectParticipant);
  const toggleLockMeeting = useLiveKitMeetingStore((state) => state.toggleLockMeeting);
  const updateMeetingSettings = useLiveKitMeetingStore((state) => state.updateMeetingSettings);
  const admitAllWaitingGuests = useLiveKitMeetingStore((state) => state.admitAllWaitingGuests);
  const endMeeting = useMeetingStore((state) => state.endMeeting);

  if (activeSidebar !== "participants") return null;

  const extractRawId = (identity) => {
    if (identity.startsWith("user:")) return identity.slice(5);
    if (identity.startsWith("guest:")) return identity.slice(6);
    return identity;
  };

  const handleEndForAll = async () => {
    if (!window.confirm("End this meeting for all participants?")) return;
    const ended = await endMeeting(meetingId);
    if (ended) onMeetingEnded?.();
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-xs flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-[var(--text-primary)] shadow-2xl sm:static sm:w-[320px]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <h2 className="text-sm font-semibold">Participants ({participants.length})</h2>
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label="Close participants panel"
          onPress={() => setActiveSidebar(null)}
        >
          <XIcon className="size-4 text-zinc-300" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 text-xs">
        <div className="space-y-1.5">
          {participants.map((p) => {
            const rawId = extractRawId(p.identity);
            const role = p.attributes?.role || "PARTICIPANT";
            return (
              <div
                key={p.identity}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{p.name || p.identity}</p>
                  <p className="text-[10px] text-zinc-400">{role}</p>
                </div>

                {isModerator && role !== "HOST" ? (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title="Request mute"
                      onClick={() =>
                        muteParticipant(meetingId, rawId, {
                          mode: "REQUEST",
                          mediaType: "MICROPHONE",
                        })
                      }
                      className="rounded p-1 hover:bg-white/10"
                    >
                      <MicOffIcon className="size-3.5 text-zinc-300" />
                    </button>
                    <button
                      type="button"
                      title="Disable microphone permission"
                      onClick={() =>
                        muteParticipant(meetingId, rawId, {
                          mode: "RESTRICT",
                          mediaType: "MICROPHONE",
                        })
                      }
                      className="rounded p-1 hover:bg-white/10"
                    >
                      <ShieldIcon className="size-3.5 text-amber-400" />
                    </button>
                    <button
                      type="button"
                      title="Disable camera permission"
                      onClick={() =>
                        muteParticipant(meetingId, rawId, {
                          mode: "RESTRICT",
                          mediaType: "CAMERA",
                        })
                      }
                      className="rounded p-1 hover:bg-white/10"
                    >
                      <VideoOffIcon className="size-3.5 text-amber-400" />
                    </button>
                    <button
                      type="button"
                      title="Remove from meeting"
                      onClick={() => disconnectParticipant(meetingId, rawId)}
                      className="rounded p-1 hover:bg-white/10"
                    >
                      <UserXIcon className="size-3.5 text-danger" />
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {isModerator && meetingId ? (
          <>
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold uppercase tracking-wide text-zinc-400">
                  Host Controls
                </span>
                <Button
                  variant={isLocked ? "danger" : "secondary"}
                  size="sm"
                  onPress={() => toggleLockMeeting(meetingId, !isLocked)}
                >
                  {isLocked ? (
                    <>
                      <UnlockIcon className="size-3.5" /> Unlock
                    </>
                  ) : (
                    <>
                      <LockIcon className="size-3.5" /> Lock
                    </>
                  )}
                </Button>
              </div>

              <label className="flex items-center justify-between">
                <span>Allow screen sharing</span>
                <input
                  type="checkbox"
                  checked={meetingSettings.allowParticipantScreenShare !== false}
                  onChange={(e) =>
                    updateMeetingSettings(meetingId, {
                      allowParticipantScreenShare: e.target.checked,
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between">
                <span>Allow participant chat</span>
                <input
                  type="checkbox"
                  checked={meetingSettings.allowParticipantChat !== false}
                  onChange={(e) =>
                    updateMeetingSettings(meetingId, { allowParticipantChat: e.target.checked })
                  }
                />
              </label>

              <label className="flex items-center justify-between">
                <span>Allow participant mics</span>
                <input
                  type="checkbox"
                  checked={meetingSettings.allowParticipantMicrophones !== false}
                  onChange={(e) =>
                    updateMeetingSettings(meetingId, {
                      allowParticipantMicrophones: e.target.checked,
                    })
                  }
                />
              </label>

              <label className="flex items-center justify-between">
                <span>Allow participant cameras</span>
                <input
                  type="checkbox"
                  checked={meetingSettings.allowParticipantCameras !== false}
                  onChange={(e) =>
                    updateMeetingSettings(meetingId, {
                      allowParticipantCameras: e.target.checked,
                    })
                  }
                />
              </label>

              <Button
                variant="secondary"
                size="sm"
                fullWidth
                onPress={() => admitAllWaitingGuests(meetingId)}
              >
                Admit All Waiting Guests
              </Button>

              {isHost ? (
                <Button variant="danger" size="sm" fullWidth onPress={handleEndForAll}>
                  End Meeting for Everyone
                </Button>
              ) : null}
            </div>

            <GuestAdmissionControls meetingId={meetingId} />
          </>
        ) : null}
      </div>
    </aside>
  );
}
