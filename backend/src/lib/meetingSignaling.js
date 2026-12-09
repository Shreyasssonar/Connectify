import mongoose from "mongoose";
import Meeting from "../models/meeting.model.js";
import MeetingParticipant from "../models/meetingParticipant.model.js";
import User from "../models/user.model.js";
import { canInviteToMeeting } from "./meetingHelpers.js";
import { getUserRoom } from "./presence.js";
import { SlidingWindowRateLimiter } from "./socketAuth.js";

/**
 * Registers authenticated Socket.IO handlers for real-time meeting invitations,
 * accept/decline responses, and join/leave presence updates.
 */
export function createMeetingSignalingManager({
  ioInstance,
  findMeetingById = (id) => Meeting.findById(id),
  findParticipant = (meetingId, userId) => MeetingParticipant.findOne({ meetingId, userId }),
  findParticipants = (meetingId) =>
    MeetingParticipant.find({ meetingId, status: { $ne: "REMOVED" } })
      .select("userId")
      .lean(),
  upsertInvitedParticipant = (meetingId, targetUserId, invitedBy) =>
    MeetingParticipant.updateOne(
      { meetingId, userId: targetUserId },
      { $set: { role: "PARTICIPANT", status: "INVITED", invitedBy } },
      { upsert: true },
    ),
  findUserById = (id) => User.findById(id).select("_id fullName").lean(),
} = {}) {
  const limiter = new SlidingWindowRateLimiter({ maxRequests: 40, windowMs: 10_000 });

  async function broadcastToParticipants(meetingId, event, payload, extraUserIds = []) {
    const participants = await findParticipants(meetingId);
    const rooms = Array.from(
      new Set([
        ...participants.map((p) => String(p.userId)),
        ...extraUserIds.map((id) => String(id)),
      ]),
    ).map((id) => getUserRoom(id));

    if (rooms.length > 0) {
      ioInstance.to(rooms).emit(event, payload);
    }
  }

  function registerSocketHandlers(socket) {
    const userId = String(socket.data.userId);

    socket.on("meeting:invite", async (payload) => {
      if (!limiter.isAllowed(socket.id)) return;
      const meetingId = typeof payload?.meetingId === "string" ? payload.meetingId.trim() : "";
      const targetUserId = typeof payload?.userId === "string" ? payload.userId.trim() : "";

      if (
        !mongoose.Types.ObjectId.isValid(meetingId) ||
        !mongoose.Types.ObjectId.isValid(targetUserId) ||
        targetUserId === userId
      ) {
        return;
      }

      try {
        const [meeting, actorParticipant] = await Promise.all([
          findMeetingById(meetingId),
          findParticipant(meetingId, userId),
        ]);
        if (!meeting || ["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) return;
        if (!canInviteToMeeting(meeting, actorParticipant)) return;

        const existingTarget = await findParticipant(meetingId, targetUserId);
        if (existingTarget && existingTarget.status !== "REMOVED") return;

        await upsertInvitedParticipant(meetingId, targetUserId, userId);
        const actor = await findUserById(userId);

        ioInstance.to(getUserRoom(targetUserId)).emit("meeting:invitation-received", {
          meetingId,
          title: meeting.title,
          meetingCode: meeting.meetingCode,
          meetingLink: meeting.meetingLink,
          scheduledStartAt: meeting.scheduledStartAt,
          timezone: meeting.timezone,
          hostName: actor?.fullName || "Host",
        });
      } catch (error) {
        console.error("Error in meeting:invite:", error.message);
      }
    });

    async function handleInviteResponse(meetingId, status) {
      if (!mongoose.Types.ObjectId.isValid(meetingId)) return;
      const participant = await findParticipant(meetingId, userId);
      if (!participant || participant.status === "REMOVED") return;

      participant.status = status;
      await participant.save();

      await broadcastToParticipants(meetingId, "meeting:invitation-updated", {
        meetingId,
        userId,
        status,
      });
    }

    socket.on("meeting:accept-invitation", (payload) => {
      if (!limiter.isAllowed(socket.id)) return;
      const meetingId = typeof payload?.meetingId === "string" ? payload.meetingId.trim() : "";
      handleInviteResponse(meetingId, "ACCEPTED").catch(() => {});
    });

    socket.on("meeting:decline-invitation", (payload) => {
      if (!limiter.isAllowed(socket.id)) return;
      const meetingId = typeof payload?.meetingId === "string" ? payload.meetingId.trim() : "";
      handleInviteResponse(meetingId, "DECLINED").catch(() => {});
    });

    socket.on("meeting:join", async (payload) => {
      if (!limiter.isAllowed(socket.id)) return;
      const meetingId = typeof payload?.meetingId === "string" ? payload.meetingId.trim() : "";
      if (!mongoose.Types.ObjectId.isValid(meetingId)) return;

      try {
        const [meeting, participant] = await Promise.all([
          findMeetingById(meetingId),
          findParticipant(meetingId, userId),
        ]);
        if (!meeting || ["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) return;
        if (!participant || participant.status === "REMOVED") return;

        participant.status = "JOINED";
        participant.joinedAt = new Date();
        participant.leftAt = null;
        await participant.save();

        await broadcastToParticipants(meetingId, "meeting:participant-joined", {
          meetingId,
          userId,
        });
      } catch (error) {
        console.error("Error in meeting:join:", error.message);
      }
    });

    socket.on("meeting:leave", async (payload) => {
      if (!limiter.isAllowed(socket.id)) return;
      const meetingId = typeof payload?.meetingId === "string" ? payload.meetingId.trim() : "";
      if (!mongoose.Types.ObjectId.isValid(meetingId)) return;

      try {
        const participant = await findParticipant(meetingId, userId);
        if (!participant || participant.status === "REMOVED") return;

        const now = new Date();
        const extra = participant.joinedAt
          ? Math.max(0, Math.round((now.getTime() - new Date(participant.joinedAt).getTime()) / 1000))
          : 0;
        participant.status = "LEFT";
        participant.leftAt = now;
        participant.attendanceDurationSeconds =
          (participant.attendanceDurationSeconds || 0) + extra;
        await participant.save();

        await broadcastToParticipants(meetingId, "meeting:participant-left", {
          meetingId,
          userId,
          leftAt: now,
        });
      } catch (error) {
        console.error("Error in meeting:leave:", error.message);
      }
    });

    socket.on("disconnect", () => {
      limiter.delete(socket.id);
    });
  }

  return { registerSocketHandlers };
}
