import crypto from "node:crypto";
import GuestParticipant from "../models/guestParticipant.model.js";
import Meeting from "../models/meeting.model.js";

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
const DEFAULT_GUEST_TOKEN_TTL_SECONDS = 3600;
const ACTIVE_GUEST_STATUSES = new Set(["WAITING", "ADMITTED", "JOINED"]);
const JOINABLE_MEETING_STATUSES = new Set(["SCHEDULED", "LIVE"]);

function getGuestSigningSecret() {
  return process.env.GUEST_TOKEN_SECRET || EPHEMERAL_FALLBACK_SECRET;
}

export function hashMeetingInvitationToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

export function generateGuestInvitationToken() {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  return { rawToken, tokenHash: hashMeetingInvitationToken(rawToken) };
}

export function computeEffectiveGuestPermissions(meeting, guest = null) {
  const settings = meeting?.settings || {};
  const guestPerms = guest?.permissions || {};
  return {
    canChat: Boolean(settings.allowGuestChat ?? true) && (guestPerms.canChat ?? true),
    canUseMicrophone:
      Boolean(settings.allowGuestMicrophone ?? true) && (guestPerms.canUseMicrophone ?? true),
    canUseCamera: Boolean(settings.allowGuestCamera ?? true) && (guestPerms.canUseCamera ?? true),
    canShareScreen:
      Boolean(settings.allowGuestScreenSharing ?? false) && (guestPerms.canShareScreen ?? true),
  };
}

export function issueGuestToken({
  guestId,
  meetingId,
  tokenVersion = 1,
  ttlSeconds = Number.parseInt(process.env.GUEST_TOKEN_TTL_SECONDS || "", 10) ||
    DEFAULT_GUEST_TOKEN_TTL_SECONDS,
}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    typ: "GUEST_MEETING",
    guestId: String(guestId),
    meetingId: String(meetingId),
    tokenVersion,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getGuestSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

export function verifyGuestToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getGuestSigningSecret())
    .update(encodedPayload)
    .digest("base64url");

  const bufA = Buffer.from(providedSig, "utf8");
  const bufB = Buffer.from(expectedSig, "utf8");
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (payload?.typ !== "GUEST_MEETING" || !payload?.guestId || !payload?.meetingId) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function validateGuestSessionFromToken(
  token,
  {
    findGuestByGuestId = (guestId) => GuestParticipant.findOne({ guestId }),
    findMeetingById = (meetingId) => Meeting.findById(meetingId),
  } = {},
) {
  const payload = verifyGuestToken(token);
  if (!payload) {
    return { errorStatus: 401, errorMessage: "Invalid or expired guest token" };
  }

  const [guest, meeting] = await Promise.all([
    findGuestByGuestId(payload.guestId),
    findMeetingById(payload.meetingId),
  ]);

  if (!guest || String(guest.meetingId) !== String(payload.meetingId)) {
    return { errorStatus: 401, errorMessage: "Guest session not found for this meeting" };
  }

  if (guest.tokenVersion !== payload.tokenVersion) {
    return { errorStatus: 401, errorMessage: "Guest session has been revoked" };
  }

  if (!ACTIVE_GUEST_STATUSES.has(guest.status)) {
    return { errorStatus: 403, errorMessage: `Guest access is ${guest.status.toLowerCase()}` };
  }

  if (!meeting || !JOINABLE_MEETING_STATUSES.has(meeting.status)) {
    return { errorStatus: 410, errorMessage: "Meeting is no longer active" };
  }

  return { guest, meeting, payload };
}

export async function protectGuestRoute(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const token = bearerToken || (typeof req.headers["x-guest-token"] === "string" ? req.headers["x-guest-token"].trim() : "");

    if (!token) {
      return res.status(401).json({ message: "Missing guest authentication token" });
    }

    const { guest, meeting, errorStatus, errorMessage } = await validateGuestSessionFromToken(token);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    req.guest = guest;
    req.meeting = meeting;
    return next();
  } catch (error) {
    console.error("Error in protectGuestRoute:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
