import crypto from "node:crypto";
import mongoose from "mongoose";
import CallSession, { CALL_TYPES } from "../models/callSession.model.js";
import Conversation from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import User from "../models/user.model.js";
import { getUserRoom } from "./presence.js";
import { SlidingWindowRateLimiter } from "./socketAuth.js";

const DEFAULT_RING_TIMEOUT_MS = Number.parseInt(process.env.CALL_RING_TIMEOUT_MS || "35000", 10) || 35_000;

/**
 * Manages active 1-to-1 call sessions, state transitions, multi-device ringing,
 * and authenticated WebRTC signaling over Socket.IO.
 */
export function createCallSignalingManager({
  ioInstance,
  presence,
  ringTimeoutMs = DEFAULT_RING_TIMEOUT_MS,
  findConversationById = (id) => Conversation.findOne({ _id: id, type: "DIRECT", isActive: true }).lean(),
  findConversationMembers = (conversationId) =>
    ConversationMember.find({ conversationId, isActive: true }).select("userId").lean(),
  findUserById = (id) => User.findById(id).select("_id fullName profilePic").lean(),
  createCallSession = (doc) => CallSession.create(doc),
  updateCallSession = (callId, update) => CallSession.updateOne({ callId }, { $set: update }),
} = {}) {
  /** @type {Map<string, object>} */
  const activeCallsById = new Map();
  /** @type {Map<string, string>} */
  const activeCallByUserId = new Map();

  const signalingLimiter = new SlidingWindowRateLimiter({ maxRequests: 120, windowMs: 10_000 });

  function cleanupCall(call) {
    if (!call) return;
    if (call.ringTimer) {
      clearTimeout(call.ringTimer);
      call.ringTimer = null;
    }
    if (call.disconnectTimer) {
      clearTimeout(call.disconnectTimer);
      call.disconnectTimer = null;
    }
    activeCallsById.delete(call.callId);
    if (activeCallByUserId.get(call.callerId) === call.callId) {
      activeCallByUserId.delete(call.callerId);
    }
    if (activeCallByUserId.get(call.recipientId) === call.callId) {
      activeCallByUserId.delete(call.recipientId);
    }
  }

  function getActiveCallForUser(userId) {
    const callId = activeCallByUserId.get(String(userId));
    return callId ? activeCallsById.get(callId) || null : null;
  }

  async function finalizeCall(call, { status, endedBy = null, failureReason = "" }) {
    if (!call || call.finalized) return null;
    call.finalized = true;
    call.status = status;

    const now = new Date();
    const duration =
      call.acceptedAt && status === "ENDED"
        ? Math.max(0, Math.round((now.getTime() - call.acceptedAt.getTime()) / 1000))
        : 0;

    cleanupCall(call);

    try {
      await updateCallSession(call.callId, {
        status,
        endedAt: now,
        duration,
        endedBy,
        failureReason,
      });
    } catch (err) {
      console.error("Error updating CallSession:", err.message);
    }

    return { duration, endedAt: now };
  }

  function registerSocketHandlers(socket) {
    const userId = String(socket.data.userId);

    socket.on("call:initiate", async (payload) => {
      if (!signalingLimiter.isAllowed(socket.id)) return;

      const conversationId =
        typeof payload?.conversationId === "string" ? payload.conversationId.trim() : "";
      const callType = typeof payload?.callType === "string" ? payload.callType.trim() : "";

      if (!mongoose.Types.ObjectId.isValid(conversationId) || !CALL_TYPES.includes(callType)) {
        socket.emit("call:failed", { reason: "Invalid conversationId or callType" });
        return;
      }

      try {
        if (activeCallByUserId.has(userId)) {
          socket.emit("call:failed", { reason: "You are already in an active call" });
          return;
        }

        const conversation = await findConversationById(conversationId);
        if (!conversation) {
          socket.emit("call:failed", { reason: "Direct conversation not found" });
          return;
        }

        const members = await findConversationMembers(conversationId);
        const memberIds = members.map((m) => String(m.userId));
        if (!memberIds.includes(userId)) {
          socket.emit("call:failed", { reason: "Not authorized to call in this conversation" });
          return;
        }

        const recipientId = memberIds.find((id) => id !== userId);
        if (!recipientId || recipientId === userId) {
          socket.emit("call:failed", { reason: "Invalid call recipient" });
          return;
        }

        const callId = crypto.randomUUID();
        const now = new Date();

        // Handle offline recipient
        if (!presence.isUserOnline(recipientId)) {
          await createCallSession({
            callId,
            conversationId,
            callerId: userId,
            recipientId,
            callType,
            status: "MISSED",
            startedAt: now,
            endedAt: now,
            failureReason: "Recipient offline",
          });
          socket.emit("call:missed", {
            callId,
            conversationId,
            callType,
            reason: "User is currently offline",
          });
          return;
        }

        // Handle busy recipient
        if (activeCallByUserId.has(recipientId)) {
          await createCallSession({
            callId,
            conversationId,
            callerId: userId,
            recipientId,
            callType,
            status: "BUSY",
            startedAt: now,
            endedAt: now,
            failureReason: "Recipient busy",
          });
          socket.emit("call:busy", {
            callId,
            conversationId,
            callType,
            reason: "User is busy on another call",
          });
          return;
        }

        const [callerUser, recipientUser] = await Promise.all([
          findUserById(userId),
          findUserById(recipientId),
        ]);

        const callerInfo = {
          _id: userId,
          fullName: callerUser?.fullName || "User",
          profilePic: callerUser?.profilePic || "",
        };
        const recipientInfo = {
          _id: recipientId,
          fullName: recipientUser?.fullName || "User",
          profilePic: recipientUser?.profilePic || "",
        };

        await createCallSession({
          callId,
          conversationId,
          callerId: userId,
          recipientId,
          callType,
          status: "RINGING",
          startedAt: now,
        });

        const call = {
          callId,
          conversationId,
          callerId: userId,
          recipientId,
          callerInfo,
          recipientInfo,
          callType,
          status: "RINGING",
          callerSocketId: socket.id,
          acceptedSocketId: null,
          acceptedAt: null,
          finalized: false,
          ringTimer: null,
          disconnectTimer: null,
        };

        call.ringTimer = setTimeout(async () => {
          if (call.status !== "RINGING" || call.finalized) return;
          await finalizeCall(call, {
            status: "MISSED",
            failureReason: "No answer (ring timeout)",
          });
          ioInstance.to([getUserRoom(userId), getUserRoom(recipientId)]).emit("call:missed", {
            callId,
            conversationId,
            callType,
            reason: "No answer",
          });
        }, ringTimeoutMs);

        activeCallsById.set(callId, call);
        activeCallByUserId.set(userId, callId);
        activeCallByUserId.set(recipientId, callId);

        socket.emit("call:ringing", {
          callId,
          conversationId,
          callType,
          recipient: recipientInfo,
        });

        ioInstance.to(getUserRoom(recipientId)).emit("call:incoming", {
          callId,
          conversationId,
          callType,
          caller: callerInfo,
        });
      } catch (error) {
        console.error("Error in call:initiate:", error.message);
        socket.emit("call:failed", { reason: "Failed to initiate call" });
      }
    });

    socket.on("call:accept", async (payload) => {
      if (!signalingLimiter.isAllowed(socket.id)) return;
      const callId = typeof payload?.callId === "string" ? payload.callId.trim() : "";
      const call = activeCallsById.get(callId);

      if (!call || call.recipientId !== userId || call.status !== "RINGING") {
        return;
      }

      if (call.ringTimer) {
        clearTimeout(call.ringTimer);
        call.ringTimer = null;
      }

      call.status = "ACCEPTED";
      call.acceptedSocketId = socket.id;
      call.acceptedAt = new Date();

      await updateCallSession(callId, {
        status: "ACCEPTED",
        acceptedAt: call.acceptedAt,
      });

      ioInstance.to(call.callerSocketId).emit("call:accepted", {
        callId,
        conversationId: call.conversationId,
        callType: call.callType,
        recipient: call.recipientInfo,
      });

      // Notify all other recipient devices to stop ringing without exposing socket IDs
      ioInstance.to(getUserRoom(call.recipientId)).except(socket.id).emit("call:accepted", {
        callId,
        conversationId: call.conversationId,
        callType: call.callType,
        acceptedElsewhere: true,
      });

      ioInstance.to(socket.id).emit("call:accepted", {
        callId,
        conversationId: call.conversationId,
        callType: call.callType,
        acceptedByCurrentDevice: true,
      });
    });

    socket.on("call:reject", async (payload) => {
      if (!signalingLimiter.isAllowed(socket.id)) return;
      const callId = typeof payload?.callId === "string" ? payload.callId.trim() : "";
      const call = activeCallsById.get(callId);

      if (!call || call.recipientId !== userId || call.status !== "RINGING") {
        return;
      }

      await finalizeCall(call, { status: "REJECTED", endedBy: userId });

      ioInstance.to([getUserRoom(call.callerId), getUserRoom(call.recipientId)]).emit("call:rejected", {
        callId,
        conversationId: call.conversationId,
        rejectedBy: userId,
      });
    });

    socket.on("call:cancel", async (payload) => {
      if (!signalingLimiter.isAllowed(socket.id)) return;
      const callId = typeof payload?.callId === "string" ? payload.callId.trim() : "";
      const call = activeCallsById.get(callId);

      if (!call || call.callerId !== userId || call.status !== "RINGING") {
        return;
      }

      await finalizeCall(call, { status: "CANCELLED", endedBy: userId });

      ioInstance.to([getUserRoom(call.callerId), getUserRoom(call.recipientId)]).emit("call:cancelled", {
        callId,
        conversationId: call.conversationId,
        cancelledBy: userId,
      });
    });

    socket.on("call:end", async (payload) => {
      if (!signalingLimiter.isAllowed(socket.id)) return;
      const callId = typeof payload?.callId === "string" ? payload.callId.trim() : "";
      const call = activeCallsById.get(callId);

      if (!call || (call.callerId !== userId && call.recipientId !== userId)) {
        return;
      }

      const result = await finalizeCall(call, { status: "ENDED", endedBy: userId });
      ioInstance.to([getUserRoom(call.callerId), getUserRoom(call.recipientId)]).emit("call:ended", {
        callId,
        conversationId: call.conversationId,
        endedBy: userId,
        duration: result?.duration || 0,
      });
    });

    function forwardSignalingEvent(eventName, payload, dataKey) {
      if (!signalingLimiter.isAllowed(socket.id)) return;
      const callId = typeof payload?.callId === "string" ? payload.callId.trim() : "";
      const call = activeCallsById.get(callId);

      if (!call || (call.callerId !== userId && call.recipientId !== userId)) {
        return;
      }
      if (call.status !== "ACCEPTED" && call.status !== "RINGING") {
        return;
      }

      const isCaller = call.callerId === userId;
      const targetSocketId = isCaller ? call.acceptedSocketId : call.callerSocketId;
      const targetUserId = isCaller ? call.recipientId : call.callerId;
      const target = targetSocketId || getUserRoom(targetUserId);

      ioInstance.to(target).emit(eventName, {
        callId,
        fromUserId: userId,
        [dataKey]: payload?.[dataKey],
      });
    }

    socket.on("call:offer", (payload) => forwardSignalingEvent("call:offer", payload, "offer"));
    socket.on("call:answer", (payload) => forwardSignalingEvent("call:answer", payload, "answer"));
    socket.on("call:ice-candidate", (payload) =>
      forwardSignalingEvent("call:ice-candidate", payload, "candidate"),
    );
    socket.on("call:media-state", (payload) =>
      forwardSignalingEvent("call:media-state-updated", payload, "mediaState"),
    );

    socket.on("disconnect", async () => {
      signalingLimiter.delete(socket.id);

      const call = getActiveCallForUser(userId);
      if (!call || call.finalized) return;

      const isCallSocket =
        call.callerSocketId === socket.id || call.acceptedSocketId === socket.id;

      if (call.status === "RINGING") {
        if (call.callerSocketId === socket.id) {
          await finalizeCall(call, {
            status: "CANCELLED",
            endedBy: userId,
            failureReason: "Caller disconnected",
          });
          ioInstance.to(getUserRoom(call.recipientId)).emit("call:cancelled", {
            callId: call.callId,
            conversationId: call.conversationId,
            cancelledBy: userId,
          });
        }
        return;
      }

      if (call.status === "ACCEPTED" && isCallSocket) {
        const result = await finalizeCall(call, {
          status: "ENDED",
          endedBy: userId,
          failureReason: "Peer disconnected",
        });
        ioInstance.to([getUserRoom(call.callerId), getUserRoom(call.recipientId)]).emit("call:ended", {
          callId: call.callId,
          conversationId: call.conversationId,
          endedBy: userId,
          duration: result?.duration || 0,
          reason: "Peer disconnected",
        });
      }
    });
  }

  return {
    registerSocketHandlers,
    activeCallsById,
    activeCallByUserId,
    getActiveCallForUser,
  };
}
