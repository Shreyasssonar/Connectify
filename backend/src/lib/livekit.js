import crypto from "node:crypto";
import { RoomServiceClient, TrackSource } from "livekit-server-sdk";
import prisma from "./prisma.js";

export function getLiveKitConfig() {
  const url = (process.env.LIVEKIT_URL || "").trim();
  const apiKey = (process.env.LIVEKIT_API_KEY || "").trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET || "").trim();
  return { url, apiKey, apiSecret };
}

export function hasLiveKitConfig() {
  const { url, apiKey, apiSecret } = getLiveKitConfig();
  return Boolean(url && apiKey && apiSecret);
}

export function assertLiveKitConfig() {
  const { url, apiKey, apiSecret } = getLiveKitConfig();
  if (!url || !apiKey || !apiSecret) {
    throw new Error(
      "LiveKit is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET.",
    );
  }
  return { url, apiKey, apiSecret };
}

export function toLiveKitHttpUrl(wsUrl) {
  if (wsUrl.startsWith("wss://")) return `https://${wsUrl.slice(6)}`;
  if (wsUrl.startsWith("ws://")) return `http://${wsUrl.slice(5)}`;
  return wsUrl;
}

export function createRoomServiceClient() {
  const { url, apiKey, apiSecret } = assertLiveKitConfig();
  return new RoomServiceClient(toLiveKitHttpUrl(url), apiKey, apiSecret);
}

export function generateLiveKitRoomName() {
  return `lk-${crypto.randomUUID()}`;
}

/**
 * Idempotently assigns a unique LiveKit room name to a Meeting and ensures
 * the room exists on the LiveKit server.
 */
export async function ensureMeetingLiveKitRoom(
  meeting,
  {
    findAndAssignRoom = async (meetingId, roomName) => {
      const res = await prisma.meeting.updateMany({
        where: {
          id: meetingId,
          OR: [{ livekitRoomName: null }, { livekitRoomName: "" }],
        },
        data: { livekitRoomName: roomName },
      });
      if (res.count === 0) return null;
      return prisma.meeting.findUnique({ where: { id: meetingId } });
    },
    findMeetingById = (meetingId) => prisma.meeting.findUnique({ where: { id: meetingId } }),
    roomServiceFactory = createRoomServiceClient,
  } = {},
) {
  let roomName = meeting.livekitRoomName;
  const meetingId = meeting._id || meeting.id;

  if (!roomName) {
    const candidate = generateLiveKitRoomName();
    const updated = await findAndAssignRoom(meetingId, candidate);
    if (updated?.livekitRoomName) {
      roomName = updated.livekitRoomName;
    } else {
      const latest = await findMeetingById(meetingId);
      roomName = latest?.livekitRoomName || candidate;
    }
  }

  if (hasLiveKitConfig()) {
    const client = roomServiceFactory();
    try {
      await client.createRoom({
        name: roomName,
        emptyTimeout: 300,
        maxParticipants: 100,
      });
    } catch (err) {
      if (!/already exists/i.test(err?.message || "")) {
        throw err;
      }
    }
  }

  return roomName;
}

export async function closeLiveKitRoom(
  roomName,
  { roomServiceFactory = createRoomServiceClient } = {},
) {
  if (!roomName || !hasLiveKitConfig()) return;
  try {
    const client = roomServiceFactory();
    await client.deleteRoom(roomName);
  } catch (err) {
    if (!/not found/i.test(err?.message || "")) {
      console.error("Error deleting LiveKit room:", err.message);
    }
  }
}

export async function updateLiveKitParticipantPermissions(
  roomName,
  identity,
  { canUseMicrophone, canUseCamera, canShareScreen = false, canChat = true },
  { roomServiceFactory = createRoomServiceClient } = {},
) {
  if (!roomName || !identity || !hasLiveKitConfig()) return;
  const client = roomServiceFactory();
  const canPublishSources = [];
  if (canUseMicrophone) canPublishSources.push(TrackSource.MICROPHONE);
  if (canUseCamera) canPublishSources.push(TrackSource.CAMERA);
  if (canShareScreen) {
    canPublishSources.push(TrackSource.SCREEN_SHARE);
    canPublishSources.push(TrackSource.SCREEN_SHARE_AUDIO);
  }

  await client.updateParticipant(roomName, identity, {
    permission: {
      canPublish: canPublishSources.length > 0,
      canSubscribe: true,
      canPublishData: Boolean(canChat),
      canPublishSources,
    },
  });
}

export async function disconnectLiveKitParticipant(
  roomName,
  identity,
  { roomServiceFactory = createRoomServiceClient } = {},
) {
  if (!roomName || !identity || !hasLiveKitConfig()) return;
  try {
    const client = roomServiceFactory();
    await client.removeParticipant(roomName, identity);
  } catch (err) {
    if (!/not found/i.test(err?.message || "")) {
      console.error("Error disconnecting LiveKit participant:", err.message);
    }
  }
}
