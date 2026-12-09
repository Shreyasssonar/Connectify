import User from "../models/user.model.js";
import { presenceManager } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import { isValidObjectId } from "./conversation.controller.js";

const searchRateLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 });
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatPublicUser(u) {
  return {
    _id: u._id,
    username: u.username || "",
    displayName: u.fullName || "User",
    avatar: u.profilePic || "",
    bio: u.bio || "",
    isOnline: presenceManager.isUserOnline(u._id),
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
    const skip = (page - 1) * limit;

    const myBlockedIds = Array.isArray(me.blockedUsers) ? me.blockedUsers : [];
    const baseFilter = {
      _id: { $ne: me._id, $nin: myBlockedIds },
      isActive: { $ne: false },
      isDiscoverable: { $ne: false },
      blockedUsers: { $ne: me._id },
    };

    const isEmailQuery = EMAIL_REGEX.test(rawQ);
    let searchFilter;
    let normalizedUsernameQuery = "";

    if (isEmailQuery) {
      // Exact lowercase match only; respects searchableByEmail to prevent email enumeration.
      searchFilter = {
        ...baseFilter,
        email: rawQ.toLowerCase(),
        searchableByEmail: { $ne: false },
      };
    } else {
      normalizedUsernameQuery = rawQ.replace(/^@+/, "").trim().toLowerCase();
      if (!normalizedUsernameQuery) {
        return res.status(400).json({
          success: false,
          message: "Search query 'q' cannot be empty",
        });
      }

      const escapedUsername = escapeRegex(normalizedUsernameQuery);
      const escapedName = escapeRegex(rawQ);

      searchFilter = {
        ...baseFilter,
        $or: [
          {
            username: { $regex: `^${escapedUsername}`, $options: "i" },
            searchableByUsername: { $ne: false },
          },
          {
            fullName: { $regex: escapedName, $options: "i" },
          },
        ],
      };
    }

    const candidates = await User.find(searchFilter)
      .select("_id username fullName profilePic bio")
      .skip(skip)
      .limit(limit + 1)
      .lean();

    const hasMore = candidates.length > limit;
    const pageItems = hasMore ? candidates.slice(0, limit) : candidates;

    // Prioritize exact username match at the top when not an email search
    if (!isEmailQuery && pageItems.length > 1) {
      pageItems.sort((a, b) => {
        const aExact = a.username === normalizedUsernameQuery ? 1 : 0;
        const bExact = b.username === normalizedUsernameQuery ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        return String(a.fullName || "").localeCompare(String(b.fullName || ""));
      });
    }

    return res.status(200).json({
      success: true,
      users: pageItems.map(formatPublicUser),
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

    if (!isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    if (String(me._id) === String(targetUserId)) {
      return res.status(400).json({ message: "Cannot block yourself" });
    }

    await User.updateOne({ _id: me._id }, { $addToSet: { blockedUsers: targetUserId } });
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

    if (!isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    await User.updateOne({ _id: me._id }, { $pull: { blockedUsers: targetUserId } });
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

    const updated = await User.findByIdAndUpdate(
      me._id,
      { $set: updates },
      { returnDocument: "after", runValidators: true },
    ).select("-clerkId");

    return res.status(200).json({ user: updated });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: "Username is already taken" });
    }
    console.error("Error in updateDiscoverySettings:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
