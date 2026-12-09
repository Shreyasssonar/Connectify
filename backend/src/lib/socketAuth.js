import { verifyToken } from "@clerk/express";
import User from "../models/user.model.js";
import { validateGuestSessionFromToken } from "./guestAuth.js";

/**
 * Simple sliding-window rate limiter for socket connections and events.
 */
export class SlidingWindowRateLimiter {
  constructor({ maxRequests = 30, windowMs = 60_000 } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    /** @type {Map<string, number[]>} */
    this.hits = new Map();
  }

  isAllowed(key, now = Date.now()) {
    const timestamps = this.hits.get(key) || [];
    const cutoff = now - this.windowMs;
    const recent = timestamps.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      this.hits.set(key, recent);
      return false;
    }

    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  delete(key) {
    this.hits.delete(key);
  }
}

/**
 * Creates Socket.IO authentication middleware backed by Clerk JWT verification
 * and MongoDB user lookup. Never trusts query parameters or client-supplied user IDs.
 */
export function createSocketAuthMiddleware({
  verifyTokenFn = verifyToken,
  findUserByClerkId = (clerkId) =>
    User.findOne({ clerkId }).select("_id clerkId fullName email profilePic"),
  validateGuestTokenFn = validateGuestSessionFromToken,
  secretKey = process.env.CLERK_SECRET_KEY,
  connectionLimiter = new SlidingWindowRateLimiter({ maxRequests: 60, windowMs: 60_000 }),
} = {}) {
  return async function socketAuthMiddleware(socket, next) {
    try {
      const clientIp = socket.handshake.address || "unknown";
      if (connectionLimiter && !connectionLimiter.isAllowed(clientIp)) {
        return next(new Error("Authentication error: Too many connection attempts"));
      }

      const rawGuestToken = socket.handshake.auth?.guestToken;
      const guestToken = typeof rawGuestToken === "string" ? rawGuestToken.trim() : "";
      const rawToken = socket.handshake.auth?.token;
      const token = typeof rawToken === "string" ? rawToken.trim() : "";

      if (guestToken && !token) {
        const { guest, meeting, errorMessage } = await validateGuestTokenFn(guestToken);
        if (errorMessage) {
          return next(new Error(`Authentication error: ${errorMessage}`));
        }
        // Strictly isolated guest context; never populate userId or clerkId.
        socket.data.isGuest = true;
        socket.data.guestId = guest.guestId;
        socket.data.meetingId = String(meeting._id);
        return next();
      }

      if (!token) {
        return next(new Error("Authentication error: Missing authentication token"));
      }

      if (!secretKey) {
        console.error("Socket authentication misconfigured: CLERK_SECRET_KEY is not set");
        return next(new Error("Authentication error: Server configuration error"));
      }

      let payload;
      try {
        payload = await verifyTokenFn(token, { secretKey });
      } catch {
        return next(new Error("Authentication error: Invalid or expired token"));
      }

      const clerkId = payload?.sub;
      if (!clerkId || typeof clerkId !== "string") {
        return next(new Error("Authentication error: Invalid token payload"));
      }

      const user = await findUserByClerkId(clerkId);
      if (!user) {
        return next(new Error("Authentication error: User profile not found"));
      }

      // Attach verified server-side identity; ignore any client-supplied query/payload userIds.
      socket.data.userId = String(user._id);
      socket.data.clerkId = clerkId;

      return next();
    } catch (error) {
      console.error("Unexpected error in socketAuthMiddleware:", error.message);
      return next(new Error("Authentication error: Internal server error"));
    }
  };
}
