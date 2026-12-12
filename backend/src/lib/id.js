const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id) {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

/**
 * Alias for route parameter validation across controllers.
 */
export function isValidId(id) {
  return isValidUuid(id);
}

/**
 * Attaches `_id` mirroring `id` so existing frontend/API consumers that read `_id` keep working seamlessly.
 */
export function withLegacyId(record) {
  if (!record || typeof record !== "object") return record;
  if (record.id && !record._id) {
    return { ...record, _id: record.id };
  }
  return record;
}

export function formatUser(user, { includeClerkId = false } = {}) {
  if (!user) return null;
  const formatted = {
    _id: user.id,
    id: user.id,
    ...(includeClerkId ? { clerkId: user.clerkId } : {}),
    email: user.email,
    username: user.username || undefined,
    fullName: user.fullName,
    profilePic: user.profilePic || "",
    bio: user.bio || "",
    isActive: user.isActive,
    isDiscoverable: user.isDiscoverable,
    searchableByEmail: user.searchableByEmail,
    searchableByUsername: user.searchableByUsername,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
  return formatted;
}
