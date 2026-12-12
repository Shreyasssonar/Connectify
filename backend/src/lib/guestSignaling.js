import prisma from "./prisma.js";
import { SlidingWindowRateLimiter } from "./socketAuth.js";

export function getMeetingGuestRoom(meetingId) {
  return `meeting-guest:${String(meetingId)}`;
}

export function getGuestPersonalRoom(guestId) {
  return `guest:${String(guestId)}`;
}

export function disconnectGuestSockets(ioInstance, guestId, reasonEvent = null, payload = {}) {
  if (!ioInstance || !guestId) return;
  const room = getGuestPersonalRoom(guestId);
  if (reasonEvent) {
    ioInstance.to(room).emit(reasonEvent, payload);
  }
  ioInstance.in(room).disconnectSockets(true);
}

export async function revokeMeetingGuestSessions(ioInstance, meetingId) {
  if (!meetingId) return;
  const now = new Date();
  await prisma.guestParticipant.updateMany({
    where: {
      meetingId,
      status: { in: ["PENDING", "WAITING", "ADMITTED", "JOINED"] },
    },
    data: {
      status: "EXPIRED",
      leftAt: now,
      tokenVersion: { increment: 1 },
    },
  });

  if (ioInstance) {
    const room = getMeetingGuestRoom(meetingId);
    ioInstance.to(room).emit("guest:expired", {
      meetingId: String(meetingId),
      reason: "Meeting has ended",
    });
    ioInstance.in(room).disconnectSockets(true);
  }
}

export function createGuestSignalingManager({
  ioInstance,
  findGuestByGuestId = (guestId) =>
    prisma.guestParticipant.findUnique({ where: { guestId } }),
  findMeetingById = (meetingId) =>
    prisma.meeting.findUnique({ where: { id: meetingId } }),
  updateGuestByGuestId = (guestId, data) =>
    prisma.guestParticipant.updateMany({ where: { guestId }, data }),
} = {}) {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 40, windowMs: 10_000 });

  function registerGuestSocketHandlers(socket) {
    const guestId = String(socket.data.guestId);
    const meetingId = String(socket.data.meetingId);

    socket.join(getGuestPersonalRoom(guestId));
    socket.join(getMeetingGuestRoom(meetingId));

    socket.on("guest:join", async () => {
      if (!limiter.isAllowed(socket.id)) return;
      try {
        const [guest, meeting] = await Promise.all([
          findGuestByGuestId(guestId),
          findMeetingById(meetingId),
        ]);
        if (!guest || !meeting || !["SCHEDULED", "LIVE"].includes(meeting.status)) {
          socket.emit("guest:expired", { meetingId });
          socket.disconnect(true);
          return;
        }
        if (guest.status === "ADMITTED" || guest.status === "JOINED") {
          const now = new Date();
          await updateGuestByGuestId(guestId, {
            status: "JOINED",
            joinedAt: guest.joinedAt || now,
            lastSeenAt: now,
          });

          ioInstance.to(getMeetingGuestRoom(meetingId)).emit("guest:participant-joined", {
            meetingId,
            guestId,
            displayName: guest.displayName,
          });
        }
      } catch (error) {
        console.error("Error in guest:join:", error.message);
      }
    });

    socket.on("guest:heartbeat", async () => {
      if (!limiter.isAllowed(socket.id)) return;
      try {
        await updateGuestByGuestId(guestId, { lastSeenAt: new Date() });
      } catch {
        // Non-fatal
      }
    });

    socket.on("guest:leave", async () => {
      if (!limiter.isAllowed(socket.id)) return;
      try {
        const now = new Date();
        await prisma.guestParticipant.updateMany({
          where: { guestId, meetingId },
          data: { status: "LEFT", leftAt: now, lastSeenAt: now },
        });
        ioInstance.to(getMeetingGuestRoom(meetingId)).emit("guest:participant-left", {
          meetingId,
          guestId,
        });
      } catch (error) {
        console.error("Error in guest:leave:", error.message);
      }
    });

    socket.on("disconnect", () => {
      limiter.delete(socket.id);
    });
  }

  return { registerGuestSocketHandlers };
}
