import { clerkClient, getAuth } from "@clerk/express";
import User from "../models/user.model.js";

async function syncUserFromClerk(clerkId) {
  try {
    const clerkUser = await clerkClient.users.getUser(clerkId);
    if (!clerkUser) return null;

    const primaryEmail =
      clerkUser.emailAddresses?.find((e) => e.id === clerkUser.primaryEmailAddressId)
        ?.emailAddress ||
      clerkUser.emailAddresses?.[0]?.emailAddress ||
      "";

    const normalizedEmail = primaryEmail.trim().toLowerCase();
    if (!normalizedEmail) return null;

    const fullName =
      [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ").trim() ||
      clerkUser.username ||
      normalizedEmail.split("@")[0];

    const normalizedUsername =
      typeof clerkUser.username === "string" &&
      /^[a-z0-9_]{3,30}$/.test(clerkUser.username.trim().toLowerCase())
        ? clerkUser.username.trim().toLowerCase()
        : undefined;

    const updateDoc = {
      clerkId,
      email: normalizedEmail,
      fullName,
      profilePic: clerkUser.imageUrl || "",
      ...(normalizedUsername ? { username: normalizedUsername } : {}),
    };

    return await User.findOneAndUpdate(
      { $or: [{ clerkId }, { email: normalizedEmail }] },
      { $set: updateDoc },
      { upsert: true, returnDocument: "after" },
    );
  } catch (err) {
    console.error("Failed to auto-sync Clerk user:", err.message);
    return null;
  }
}

export async function protectRoute(req, res, next) {
  try {
    const { userId } = getAuth(req);

    if (!userId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    let user = await User.findOne({ clerkId: userId });

    if (!user) {
      user = await syncUserFromClerk(userId);
    }

    if (!user) {
      res.status(404).json({ message: "User profile is not synced yet" });
      return;
    }

    req.user = user;

    next();
  } catch (error) {
    console.error("Error in protectRoute middleware:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}
