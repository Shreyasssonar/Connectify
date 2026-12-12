import { WebhookReceiver } from "livekit-server-sdk";
import prisma from "../lib/prisma.js";
import { getLiveKitConfig } from "../lib/livekit.js";

const processedWebhookIds = new Set();

function rememberWebhookId(id) {
  if (!id) return;
  if (processedWebhookIds.size > 5000) {
    const first = processedWebhookIds.values().next().value;
    processedWebhookIds.delete(first);
  }
  processedWebhookIds.add(id);
}

export function createLiveKitWebhookHandler({
  receiverFactory = () => {
    const { apiKey, apiSecret } = getLiveKitConfig();
    return new WebhookReceiver(apiKey, apiSecret);
  },
  findMeetingByRoom = (roomName) =>
    prisma.meeting.findFirst({ where: { livekitRoomName: roomName } }),
} = {}) {
  return async function handleLiveKitWebhook(req, res) {
    try {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body.toString("utf8")
        : typeof req.body === "string"
          ? req.body
          : JSON.stringify(req.body || {});

      const authHeader = req.headers.authorization;
      const receiver = receiverFactory();

      let event;
      try {
        event = await receiver.receive(rawBody, authHeader);
      } catch {
        return res.status(401).json({ message: "Invalid LiveKit webhook signature" });
      }

      if (event.id && processedWebhookIds.has(event.id)) {
        return res.status(200).json({ ok: true, duplicate: true });
      }
      rememberWebhookId(event.id);

      const roomName = event.room?.name;
      if (!roomName) {
        return res.status(200).json({ ok: true });
      }

      const meeting = await findMeetingByRoom(roomName);
      if (!meeting) {
        return res.status(200).json({ ok: true });
      }

      const meetingId = meeting._id || meeting.id;
      const now = new Date();
      const identity = event.participant?.identity || "";

      switch (event.event) {
        case "room_started":
          if (meeting.status === "SCHEDULED") {
            await prisma.meeting.update({
              where: { id: meetingId },
              data: {
                status: "LIVE",
                actualStartedAt: meeting.actualStartedAt || now,
              },
            });
          }
          break;

        case "room_finished":
          if (meeting.status === "LIVE") {
            await prisma.meeting.update({
              where: { id: meetingId },
              data: {
                status: "ENDED",
                actualEndedAt: meeting.actualEndedAt || now,
              },
            });
          }
          break;

        case "participant_joined":
          if (identity.startsWith("user:")) {
            const userId = identity.slice(5);
            await prisma.meetingParticipant.updateMany({
              where: { meetingId, userId, status: { not: "REMOVED" } },
              data: { status: "JOINED", joinedAt: now, leftAt: null },
            });
          } else if (identity.startsWith("guest:")) {
            const guestId = identity.slice(6);
            await prisma.guestParticipant.updateMany({
              where: { meetingId, guestId, status: { in: ["ADMITTED", "JOINED"] } },
              data: { status: "JOINED", joinedAt: now, lastSeenAt: now },
            });
          }
          break;

        case "participant_left":
          if (identity.startsWith("user:")) {
            const userId = identity.slice(5);
            const part = await prisma.meetingParticipant.findFirst({
              where: { meetingId, userId },
            });
            if (part && part.status === "JOINED") {
              const extra = part.joinedAt
                ? Math.max(0, Math.round((now.getTime() - new Date(part.joinedAt).getTime()) / 1000))
                : 0;
              await prisma.meetingParticipant.update({
                where: { id: part.id },
                data: {
                  status: "LEFT",
                  leftAt: now,
                  attendanceDurationSeconds: (part.attendanceDurationSeconds || 0) + extra,
                },
              });
            }
          } else if (identity.startsWith("guest:")) {
            const guestId = identity.slice(6);
            await prisma.guestParticipant.updateMany({
              where: { meetingId, guestId, status: "JOINED" },
              data: { status: "LEFT", leftAt: now, lastSeenAt: now },
            });
          }
          break;

        default:
          break;
      }

      return res.status(200).json({ ok: true });
    } catch (error) {
      console.error("Error in handleLiveKitWebhook:", error.message);
      return res.status(500).json({ message: "Internal server error" });
    }
  };
}

export const handleLiveKitWebhook = createLiveKitWebhookHandler();
