import prisma from "../lib/prisma.js";
import { formatUser } from "../lib/id.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function findUserByClerkId(clerkId) {
  if (!clerkId) return null;
  const user = await prisma.user.findUnique({ where: { clerkId } });
  return user ? formatUser(user, { includeClerkId: true }) : null;
}

export async function findUserById(id) {
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id } });
  return user ? formatUser(user) : null;
}

export async function upsertUserFromClerk({ clerkId, email, fullName, profilePic, username }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!clerkId || !normalizedEmail) return null;

  const existingByClerk = await prisma.user.findUnique({ where: { clerkId } });
  if (existingByClerk) {
    const updated = await prisma.user.update({
      where: { id: existingByClerk.id },
      data: {
        email: normalizedEmail,
        fullName,
        profilePic: profilePic || "",
        ...(username ? { username } : {}),
      },
    });
    return formatUser(updated, { includeClerkId: true });
  }

  const existingByEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (existingByEmail) {
    const updated = await prisma.user.update({
      where: { id: existingByEmail.id },
      data: {
        clerkId,
        fullName,
        profilePic: profilePic || "",
        ...(username ? { username } : {}),
      },
    });
    return formatUser(updated, { includeClerkId: true });
  }

  const created = await prisma.user.create({
    data: {
      clerkId,
      email: normalizedEmail,
      fullName,
      profilePic: profilePic || "",
      ...(username ? { username } : {}),
      profile: {
        create: {
          displayName: fullName,
          avatarUrl: profilePic || "",
        },
      },
      settings: {
        create: {},
      },
    },
  });
  return formatUser(created, { includeClerkId: true });
}

export async function deleteUserByClerkId(clerkId) {
  if (!clerkId) return null;
  const existing = await prisma.user.findUnique({ where: { clerkId } });
  if (!existing) return null;
  await prisma.user.delete({ where: { id: existing.id } });
  return existing;
}

export async function getBlockedUserIds(userId) {
  const blocks = await prisma.userBlock.findMany({
    where: { OR: [{ blockerId: userId }, { blockedId: userId }] },
    select: { blockerId: true, blockedId: true },
  });
  const set = new Set();
  for (const b of blocks) {
    if (b.blockerId === userId) set.add(b.blockedId);
    if (b.blockedId === userId) set.add(b.blockerId);
  }
  return Array.from(set);
}

export async function isBidirectionallyBlocked(userAId, userBId) {
  const count = await prisma.userBlock.count({
    where: {
      OR: [
        { blockerId: userAId, blockedId: userBId },
        { blockerId: userBId, blockedId: userAId },
      ],
    },
  });
  return count > 0;
}

export async function blockUser(blockerId, blockedId) {
  await prisma.userBlock.upsert({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    update: {},
    create: { blockerId, blockedId },
  });
}

export async function unblockUser(blockerId, blockedId) {
  await prisma.userBlock.deleteMany({
    where: { blockerId, blockedId },
  });
}

export async function searchUsers({ meId, query, page = 1, limit = 20 }) {
  const skip = (page - 1) * limit;
  const excludedIds = await getBlockedUserIds(meId);
  excludedIds.push(meId);

  const isEmailQuery = EMAIL_REGEX.test(query);
  let where;
  let normalizedUsernameQuery = "";

  if (isEmailQuery) {
    where = {
      id: { notIn: excludedIds },
      isActive: true,
      isDiscoverable: true,
      email: query.toLowerCase(),
      searchableByEmail: true,
    };
  } else {
    normalizedUsernameQuery = query.replace(/^@+/, "").trim().toLowerCase();
    if (!normalizedUsernameQuery) {
      return { users: [], hasMore: false, isInvalidEmpty: true };
    }

    where = {
      id: { notIn: excludedIds },
      isActive: true,
      isDiscoverable: true,
      OR: [
        {
          username: { startsWith: normalizedUsernameQuery, mode: "insensitive" },
          searchableByUsername: true,
        },
        {
          fullName: { contains: query, mode: "insensitive" },
        },
      ],
    };
  }

  const candidates = await prisma.user.findMany({
    where,
    select: {
      id: true,
      username: true,
      fullName: true,
      profilePic: true,
      bio: true,
    },
    skip,
    take: limit + 1,
  });

  const hasMore = candidates.length > limit;
  const pageItems = hasMore ? candidates.slice(0, limit) : candidates;

  if (!isEmailQuery && pageItems.length > 1) {
    pageItems.sort((a, b) => {
      const aExact = a.username === normalizedUsernameQuery ? 1 : 0;
      const bExact = b.username === normalizedUsernameQuery ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;
      return String(a.fullName || "").localeCompare(String(b.fullName || ""));
    });
  }

  return { users: pageItems, hasMore, isInvalidEmpty: false };
}

export async function updateUserDiscoverySettings(userId, updates) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: updates,
  });
  return formatUser(updated);
}
