import crypto from "node:crypto";
import CallSession from "../models/callSession.model.js";
import { isValidObjectId } from "./conversation.controller.js";

const DEFAULT_STUN_URL = "stun:stun.l.google.com:19302";

/**
 * Generates time-limited HMAC-SHA1 TURN credentials (coturn REST API format)
 * so permanent TURN secrets are never exposed to the frontend.
 */
export function buildIceServers(userId) {
  const stunUrl = process.env.STUN_SERVER_URL || DEFAULT_STUN_URL;
  const iceServers = [{ urls: stunUrl }];

  const turnUrl = process.env.TURN_SERVER_URL;
  const turnSecret = process.env.TURN_SECRET;

  if (turnUrl && turnSecret) {
    const ttlSeconds = Number.parseInt(process.env.TURN_CREDENTIAL_TTL_SECONDS || "3600", 10) || 3600;
    const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
    const username = `${expiry}:${String(userId)}`;
    const credential = crypto.createHmac("sha1", turnSecret).update(username).digest("base64");

    iceServers.push({
      urls: turnUrl.split(",").map((u) => u.trim()).filter(Boolean),
      username,
      credential,
    });
  }

  return iceServers;
}

export async function getIceServers(req, res) {
  try {
    const iceServers = buildIceServers(req.user._id);
    return res.status(200).json({ iceServers });
  } catch (error) {
    console.error("Error in getIceServers:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getCallHistory(req, res) {
  try {
    const userId = req.user._id;
    const conversationId =
      typeof req.query.conversationId === "string" ? req.query.conversationId.trim() : "";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const filter = {
      $or: [{ callerId: userId }, { recipientId: userId }],
    };

    if (conversationId) {
      if (!isValidObjectId(conversationId)) {
        return res.status(400).json({ message: "Invalid conversationId" });
      }
      filter.conversationId = conversationId;
    }

    const [total, calls] = await Promise.all([
      CallSession.countDocuments(filter),
      CallSession.find(filter)
        .populate("callerId", "_id fullName profilePic")
        .populate("recipientId", "_id fullName profilePic")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return res.status(200).json({
      calls,
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + calls.length < total,
      },
    });
  } catch (error) {
    console.error("Error in getCallHistory:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getCallById(req, res) {
  try {
    const { callId } = req.params;
    const userId = req.user._id;

    const call = await CallSession.findOne({ callId })
      .populate("callerId", "_id fullName profilePic")
      .populate("recipientId", "_id fullName profilePic")
      .lean();

    if (!call) {
      return res.status(404).json({ message: "Call record not found" });
    }

    const isParticipant =
      String(call.callerId?._id || call.callerId) === String(userId) ||
      String(call.recipientId?._id || call.recipientId) === String(userId);

    if (!isParticipant) {
      return res.status(403).json({ message: "Access denied: not a call participant" });
    }

    return res.status(200).json(call);
  } catch (error) {
    console.error("Error in getCallById:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
