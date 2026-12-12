import { presenceManager } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import { isValidId } from "../lib/id.js";
import {
  blockUser as blockUserService,
  searchUsers as searchUsersService,
  unblockUser as unblockUserService,
  updateUserDiscoverySettings,
} from "../services/user.service.js";

const searchRateLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 });

function formatPublicUser(u) {
  const id = u._id || u.id;
  return {
    _id: id,
    username: u.username || "",
    displayName: u.fullName || "User",
    avatar: u.profilePic || "",
    bio: u.bio || "",
    isOnline: presenceManager.isUserOnline(id),
  };
}

export async function searchUsers(req, res) {
  try {
    const me = req.user;
    if (!searchRateLimiter.isAllowed(String(me._id))) {
      return res.status(429).json({
        success: false,
        message: "Too many search requests. Please wait a moment.",
      });
    }

    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!rawQ || rawQ.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Search query 'q' must be between 1 and 100 characters",
      });
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

    const { users, hasMore, isInvalidEmpty } = await searchUsersService({
      meId: String(me._id),
      query: rawQ,
      page,
      limit,
    });

    if (isInvalidEmpty) {
      return res.status(400).json({
        success: false,
        message: "Search query 'q' cannot be empty",
      });
    }

    return res.status(200).json({
      success: true,
      users: users.map(formatPublicUser),
      pagination: {
        page,
        limit,
        hasMore,
      },
    });
  } catch (error) {
    console.error("Error in searchUsers:", error.message);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
}

export async function blockUser(req, res) {
  try {
    const me = req.user;
    const { userId: targetUserId } = req.params;

    if (!isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    if (String(me._id) === String(targetUserId)) {
      return res.status(400).json({ message: "Cannot block yourself" });
    }

    await blockUserService(String(me._id), targetUserId);
    return res.status(200).json({ message: "User blocked", blockedUserId: targetUserId });
  } catch (error) {
    console.error("Error in blockUser:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function unblockUser(req, res) {
  try {
    const me = req.user;
    const { userId: targetUserId } = req.params;

    if (!isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    await unblockUserService(String(me._id), targetUserId);
    return res.status(200).json({ message: "User unblocked", unblockedUserId: targetUserId });
  } catch (error) {
    console.error("Error in unblockUser:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateDiscoverySettings(req, res) {
  try {
    const me = req.user;
    const updates = {};

    if (req.body?.username !== undefined) {
      const normalized = String(req.body.username || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,30}$/.test(normalized)) {
        return res.status(400).json({
          message: "Username must be 3-30 lowercase letters, numbers, or underscores",
        });
      }
      updates.username = normalized;
    }

    if (req.body?.bio !== undefined) {
      updates.bio = String(req.body.bio || "").trim().slice(0, 200);
    }
    if (req.body?.isDiscoverable !== undefined) {
      updates.isDiscoverable = Boolean(req.body.isDiscoverable);
    }
    if (req.body?.searchableByEmail !== undefined) {
      updates.searchableByEmail = Boolean(req.body.searchableByEmail);
    }
    if (req.body?.searchableByUsername !== undefined) {
      updates.searchableByUsername = Boolean(req.body.searchableByUsername);
    }

    const updated = await updateUserDiscoverySettings(String(me._id), updates);
    return res.status(200).json({ user: updated });
  } catch (error) {
    if (error?.code === "P2002") {
      return res.status(409).json({ message: "Username is already taken" });
    }
    console.error("Error in updateDiscoverySettings:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
