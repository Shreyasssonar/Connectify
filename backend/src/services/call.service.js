import prisma from "../lib/prisma.js";

function formatCallSession(call) {
  if (!call) return null;
  return {
    _id: call.id,
    id: call.id,
    callId: call.callId,
    conversationId: call.conversationId,
    callerId: call.caller
      ? {
          _id: call.caller.id,
          id: call.caller.id,
          fullName: call.caller.fullName,
          profilePic: call.caller.profilePic || "",
        }
      : call.callerId,
    recipientId: call.recipient
      ? {
          _id: call.recipient.id,
          id: call.recipient.id,
          fullName: call.recipient.fullName,
          profilePic: call.recipient.profilePic || "",
        }
      : call.recipientId,
    callType: call.callType,
    status: call.status,
    startedAt: call.startedAt,
    acceptedAt: call.acceptedAt,
    endedAt: call.endedAt,
    duration: call.duration,
    endedBy: call.endedById,
    failureReason: call.failureReason,
    createdAt: call.createdAt,
    updatedAt: call.updatedAt,
  };
}

export async function getCallHistoryForUser({ userId, conversationId = "", page = 1, limit = 20 }) {
  const skip = (page - 1) * limit;
  const where = {
    OR: [{ callerId: userId }, { recipientId: userId }],
    ...(conversationId ? { conversationId } : {}),
  };

  const [total, calls] = await Promise.all([
    prisma.callSession.count({ where }),
    prisma.callSession.findMany({
      where,
      include: {
        caller: { select: { id: true, fullName: true, profilePic: true } },
        recipient: { select: { id: true, fullName: true, profilePic: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    calls: calls.map(formatCallSession),
    pagination: {
      page,
      limit,
      total,
      hasMore: skip + calls.length < total,
    },
  };
}

export async function getCallByCallId(callId) {
  const call = await prisma.callSession.findUnique({
    where: { callId },
    include: {
      caller: { select: { id: true, fullName: true, profilePic: true } },
      recipient: { select: { id: true, fullName: true, profilePic: true } },
    },
  });
  return formatCallSession(call);
}

export async function createCallSessionRecord(doc) {
  const created = await prisma.callSession.create({
    data: {
      callId: doc.callId,
      conversationId: doc.conversationId,
      callerId: doc.callerId,
      recipientId: doc.recipientId,
      callType: doc.callType,
      status: doc.status || "INITIATING",
      startedAt: doc.startedAt || new Date(),
      acceptedAt: doc.acceptedAt || null,
      endedAt: doc.endedAt || null,
      duration: doc.duration || 0,
      endedById: doc.endedBy || null,
      failureReason: doc.failureReason || "",
    },
  });
  return formatCallSession(created);
}

export async function updateCallSessionRecord(callId, update) {
  const data = { ...update };
  if ("endedBy" in data) {
    data.endedById = data.endedBy;
    delete data.endedBy;
  }
  await prisma.callSession.updateMany({
    where: { callId },
    data,
  });
}
