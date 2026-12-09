import { AccessToken, TrackSource } from "livekit-server-sdk";
import { assertLiveKitConfig } from "./livekit.js";

export const LIVEKIT_TOKEN_TTL_SECONDS = 900; // 15 minutes

export function buildUserLiveKitIdentity(userId) {
  return `user:${String(userId)}`;
}

export function buildGuestLiveKitIdentity(guestId) {
  return `guest:${String(guestId)}`;
}

export function buildPublishSources({
  canUseMicrophone = true,
  canUseCamera = true,
  canShareScreen = false,
} = {}) {
  const sources = [];
  if (canUseMicrophone) sources.push(TrackSource.MICROPHONE);
  if (canUseCamera) sources.push(TrackSource.CAMERA);
  if (canShareScreen) {
    sources.push(TrackSource.SCREEN_SHARE);
    sources.push(TrackSource.SCREEN_SHARE_AUDIO);
  }
  return sources;
}

export async function createLiveKitParticipantToken({
  roomName,
  identity,
  name,
  role,
  isGuest = false,
  permissions = { canUseMicrophone: true, canUseCamera: true, canChat: true },
  ttlSeconds = LIVEKIT_TOKEN_TTL_SECONDS,
}) {
  const { apiKey, apiSecret } = assertLiveKitConfig();
  const canPublishSources = buildPublishSources(permissions);

  const at = new AccessToken(apiKey, apiSecret, {
    identity,
    name: String(name || "Participant").slice(0, 80),
    ttl: ttlSeconds,
    metadata: JSON.stringify({
      role,
      isGuest: Boolean(isGuest),
    }),
    attributes: {
      role: String(role),
      participantType: isGuest ? "GUEST" : "USER",
    },
  });

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: canPublishSources.length > 0,
    canSubscribe: true,
    canPublishData: Boolean(permissions.canChat),
    canPublishSources,
  });

  return at.toJwt();
}
