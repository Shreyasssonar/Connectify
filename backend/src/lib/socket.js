import express from "express";
import http from "http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import ConversationMember from "../models/conversationMember.model.js";
import { PresenceManager, getUserRoom } from "./presence.js";
import { SlidingWindowRateLimiter, createSocketAuthMiddleware } from "./socketAuth.js";
import { createCallSignalingManager } from "./callSignaling.js";
import { createMeetingSignalingManager } from "./meetingSignaling.js";
import { createGuestSignalingManager } from "./guestSignaling.js";

const app = express();
const server = http.createServer(app);

const allowedOrigin = process.env.FRONTEND_URL || "http://localhost:5173";

const io = new Server(server, {
  cors: {
    origin: [allowedOrigin],
    credentials: true,
  },
});

const presenceManager = new PresenceManager();

async function getOtherActiveMemberRooms(conversationId, userId, findMembersFn) {
  const members = await findMembersFn(conversationId);
  return members
    .map((m) => String(m.userId))
    .filter((id) => id !== String(userId))
    .map((id) => getUserRoom(id));
}

/**
 * Attaches authentication middleware and presence/room/typing lifecycle handlers to a Socket.IO server.
 */
export function configureSocketServer(
  ioInstance,
  {
    authMiddleware = createSocketAuthMiddleware(),
    presence = presenceManager,
    findConversationMembers = (conversationId) =>
      ConversationMember.find({ conversationId, isActive: true }).select("userId").lean(),
  } = {},
) {
  const eventLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 });
  const typingLimiter = new SlidingWindowRateLimiter({ maxRequests: 40, windowMs: 10_000 });
  const callSignaling = createCallSignalingManager({ ioInstance, presence });
  const meetingSignaling = createMeetingSignalingManager({ ioInstance });
  const guestSignaling = createGuestSignalingManager({ ioInstance });

  ioInstance.use(authMiddleware);

  ioInstance.on("connection", (socket) => {
    if (socket.data?.isGuest) {
      guestSignaling.registerGuestSocketHandlers(socket);
      return;
    }

    const userId = socket.data?.userId;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    const userRoom = getUserRoom(userId);
    socket.join(userRoom);
    socket.data.typingConversations = new Set();

    const isFirstConnection = presence.addSocket(userId, socket.id);

    // Send full initial online user list to the newly authenticated socket.
    socket.emit("presence:initial", { onlineUsers: presence.getOnlineUserIds() });

    // Broadcast online transition only when the user goes from 0 -> 1 active sockets.
    if (isFirstConnection) {
      socket.broadcast.emit("presence:user-online", { userId });
    }

    // Allow authenticated clients to re-sync online users after reconnection.
    socket.on("presence:sync", (payload, callback) => {
      if (!eventLimiter.isAllowed(socket.id)) return;

      if (typeof payload === "function") {
        payload({ onlineUsers: presence.getOnlineUserIds() });
        return;
      }

      if (payload !== undefined && (typeof payload !== "object" || payload === null)) {
        return;
      }

      const data = { onlineUsers: presence.getOnlineUserIds() };
      if (typeof callback === "function") {
        callback(data);
      } else {
        socket.emit("presence:initial", data);
      }
    });

    async function handleTypingEvent(eventName, payload) {
      if (!typingLimiter.isAllowed(socket.id)) return;
      const conversationId = typeof payload?.conversationId === "string" ? payload.conversationId.trim() : "";
      if (!mongoose.Types.ObjectId.isValid(conversationId)) return;

      try {
        const members = await findConversationMembers(conversationId);
        const isMember = members.some((m) => String(m.userId) === String(userId));
        if (!isMember) return;

        if (eventName === "typing:start") {
          socket.data.typingConversations.add(conversationId);
        } else {
          socket.data.typingConversations.delete(conversationId);
        }

        const otherRooms = members
          .map((m) => String(m.userId))
          .filter((id) => id !== String(userId))
          .map((id) => getUserRoom(id));

        if (otherRooms.length > 0) {
          ioInstance.to(otherRooms).emit(eventName, {
            conversationId,
            userId,
          });
        }
      } catch (error) {
        console.error(`Error in ${eventName}:`, error.message);
      }
    }

    socket.on("typing:start", (payload) => handleTypingEvent("typing:start", payload));
    socket.on("typing:stop", (payload) => handleTypingEvent("typing:stop", payload));

    callSignaling.registerSocketHandlers(socket);
    meetingSignaling.registerSocketHandlers(socket);

    socket.on("disconnect", async () => {
      eventLimiter.delete(socket.id);
      typingLimiter.delete(socket.id);

      const activeTyping = Array.from(socket.data.typingConversations || []);
      socket.data.typingConversations?.clear();

      for (const conversationId of activeTyping) {
        try {
          const otherRooms = await getOtherActiveMemberRooms(
            conversationId,
            userId,
            findConversationMembers,
          );
          if (otherRooms.length > 0) {
            ioInstance.to(otherRooms).emit("typing:stop", { conversationId, userId });
          }
        } catch {
          // Ignore cleanup errors during abrupt disconnect
        }
      }

      const isLastDisconnection = presence.removeSocket(userId, socket.id);
      if (isLastDisconnection) {
        ioInstance.emit("presence:user-offline", { userId });
      }
    });
  });

  return ioInstance;
}

configureSocketServer(io);

export { app, server, io, presenceManager, getUserRoom };
