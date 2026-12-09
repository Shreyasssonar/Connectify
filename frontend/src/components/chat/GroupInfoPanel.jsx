import { Avatar, Button, SearchField } from "@heroui/react";
import {
  CheckIcon,
  CopyIcon,
  CrownIcon,
  LinkIcon,
  LogOutIcon,
  ShieldIcon,
  Trash2Icon,
  UserPlusIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { useChatStore } from "../../store/useChatStore";
import { useAuthStore } from "../../store/useAuthStore";
import { getInitials, useSelectedConversation } from "../../hooks/useSelectedConversation";
import { formatMessageTime } from "../../lib/utils";

export function GroupInfoPanel() {
  const isGroupInfoOpen = useChatStore((state) => state.isGroupInfoOpen);
  const setGroupInfoOpen = useChatStore((state) => state.setGroupInfoOpen);
  const users = useChatStore((state) => state.users);
  const updateGroup = useChatStore((state) => state.updateGroup);
  const deleteGroup = useChatStore((state) => state.deleteGroup);
  const addGroupMembers = useChatStore((state) => state.addGroupMembers);
  const removeGroupMember = useChatStore((state) => state.removeGroupMember);
  const updateMemberRole = useChatStore((state) => state.updateMemberRole);
  const leaveGroup = useChatStore((state) => state.leaveGroup);
  const transferOwnership = useChatStore((state) => state.transferOwnership);
  const groupInvitations = useChatStore((state) => state.groupInvitations);
  const getGroupInvitations = useChatStore((state) => state.getGroupInvitations);
  const createGroupInvitation = useChatStore((state) => state.createGroupInvitation);
  const revokeGroupInvitation = useChatStore((state) => state.revokeGroupInvitation);
  const groupJoinRequests = useChatStore((state) => state.groupJoinRequests);
  const getJoinRequests = useChatStore((state) => state.getJoinRequests);
  const reviewJoinRequest = useChatStore((state) => state.reviewJoinRequest);

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  const { activeConversation } = useSelectedConversation();

  const [memberSearch, setMemberSearch] = useState("");
  const [draftName, setDraftName] = useState(null);
  const [draftDescription, setDraftDescription] = useState(null);
  const [latestInvite, setLatestInvite] = useState({ convId: null, url: "" });
  const [showAddMembers, setShowAddMembers] = useState(false);

  const isGroup = activeConversation?.type === "GROUP";
  const isAdminOrOwner =
    activeConversation?.myRole === "OWNER" || activeConversation?.myRole === "ADMIN";
  const isOwner = activeConversation?.myRole === "OWNER";

  const editName =
    draftName && activeConversation?.id && draftName.convId === activeConversation.id
      ? draftName.value
      : activeConversation?.peer?.name || "";
  const editDescription =
    draftDescription && activeConversation?.id && draftDescription.convId === activeConversation.id
      ? draftDescription.value
      : activeConversation?.description || "";
  const latestInviteUrl =
    latestInvite.convId === activeConversation?.id ? latestInvite.url : "";

  useEffect(() => {
    if (!isGroupInfoOpen || !isGroup || !activeConversation?.id) return;
    if (isAdminOrOwner) {
      getGroupInvitations(activeConversation.id);
      getJoinRequests(activeConversation.id);
    }
  }, [
    isGroupInfoOpen,
    isGroup,
    activeConversation?.id,
    isAdminOrOwner,
    getGroupInvitations,
    getJoinRequests,
  ]);

  if (!isGroupInfoOpen || !isGroup) return null;

  const members = activeConversation.members || [];
  const normalizedSearch = memberSearch.trim().toLowerCase();
  const filteredMembers = normalizedSearch
    ? members.filter(
        (m) =>
          m.fullName?.toLowerCase().includes(normalizedSearch) ||
          m.email?.toLowerCase().includes(normalizedSearch),
      )
    : members;

  const existingMemberIds = new Set(members.map((m) => String(m._id)));
  const addableUsers = users.filter((u) => !existingMemberIds.has(String(u._id)));

  const settings = activeConversation.settings || {};
  const canEditInfo =
    isOwner ||
    (isAdminOrOwner && settings.whoCanEditInfo !== "OWNER_ONLY") ||
    settings.whoCanEditInfo === "ALL_MEMBERS";

  const canAdd =
    isOwner ||
    (isAdminOrOwner && settings.whoCanAddMembers !== "OWNER_ONLY") ||
    settings.whoCanAddMembers === "ALL_MEMBERS";

  const canInvite = isAdminOrOwner || Boolean(settings.allowMemberInvites);

  const handleSaveInfo = async () => {
    if (!editName.trim()) return;
    const updated = await updateGroup(activeConversation.id, {
      name: editName.trim(),
      description: editDescription.trim(),
    });
    if (updated) {
      setDraftName(null);
      setDraftDescription(null);
    }
  };

  const handleToggleSetting = async (key, value) => {
    await updateGroup(activeConversation.id, {
      settings: { [key]: value },
    });
  };

  const handleCreateInvite = async () => {
    const inv = await createGroupInvitation(activeConversation.id, { expiresInHours: 168 });
    if (inv?.token) {
      const url = `${window.location.origin}/invite/${inv.token}`;
      setLatestInvite({ convId: activeConversation.id, url });
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Invitation link copied to clipboard");
      } catch {
        toast.success("Invitation link generated");
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!window.confirm("Deactivate this group? Historical messages will be preserved.")) return;
    await deleteGroup(activeConversation.id);
  };

  const handleConfirmLeave = async () => {
    if (!window.confirm("Leave this group?")) return;
    await leaveGroup(activeConversation.id);
  };

  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-border bg-background lg:w-84">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <h2 className="text-sm font-semibold">Group Info</h2>
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label="Close group info"
          onPress={() => setGroupInfoOpen(false)}
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 text-sm">
        {/* Profile */}
        <div className="flex flex-col items-center text-center">
          <Avatar className="mb-2 size-16">
            <Avatar.Image alt={activeConversation.peer.name} src={activeConversation.peer.avatarUrl} />
            <Avatar.Fallback className="text-lg font-semibold">
              {activeConversation.peer.initials}
            </Avatar.Fallback>
          </Avatar>
          <p className="text-base font-semibold">{activeConversation.peer.name}</p>
          <p className="text-xs text-muted">{activeConversation.peer.subtitle}</p>
          {activeConversation.description ? (
            <p className="mt-1.5 text-xs text-muted">{activeConversation.description}</p>
          ) : null}
        </div>

        {/* Edit Info */}
        {canEditInfo ? (
          <div className="space-y-2 rounded-xl border border-border bg-surface/50 p-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Edit Details</p>
            <input
              type="text"
              value={editName}
              onChange={(e) =>
                setDraftName({ convId: activeConversation.id, value: e.target.value })
              }
              placeholder="Group name"
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-accent"
            />
            <input
              type="text"
              value={editDescription}
              onChange={(e) =>
                setDraftDescription({ convId: activeConversation.id, value: e.target.value })
              }
              placeholder="Description"
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-accent"
            />
            <Button variant="primary" size="sm" fullWidth onPress={handleSaveInfo}>
              Save Details
            </Button>
          </div>
        ) : null}

        {/* Members */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Members ({members.length})
            </p>
            {canAdd ? (
              <button
                type="button"
                onClick={() => setShowAddMembers((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                <UserPlusIcon className="size-3.5" />
                Add
              </button>
            ) : null}
          </div>

          {showAddMembers && addableUsers.length > 0 ? (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-border bg-surface/60 p-2">
              {addableUsers.map((u) => (
                <button
                  key={u._id}
                  type="button"
                  onClick={() => addGroupMembers(activeConversation.id, [u._id])}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs hover:bg-background"
                >
                  <span className="truncate">{u.fullName}</span>
                  <span className="text-accent">+ Add</span>
                </button>
              ))}
            </div>
          ) : null}

          <SearchField aria-label="Search members" value={memberSearch} onChange={setMemberSearch}>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search members..." />
              {memberSearch ? <SearchField.ClearButton /> : null}
            </SearchField.Group>
          </SearchField>

          <div className="max-h-56 space-y-1 overflow-y-auto">
            {filteredMembers.map((m) => {
              const isMe = String(m._id) === String(authUser?._id);
              const isOnline = onlineUsers.includes(String(m._id));
              return (
                <div
                  key={m._id}
                  className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-surface/70"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar className="size-8 shrink-0">
                      <Avatar.Image alt={m.fullName} src={m.profilePic} />
                      <Avatar.Fallback className="text-xs">{getInitials(m.fullName)}</Avatar.Fallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium">
                        {m.fullName} {isMe ? "(You)" : ""}
                      </p>
                      <p className="text-[10px] text-muted">
                        <span className={isOnline ? "text-success" : ""}>
                          {isOnline ? "Online" : "Offline"}
                        </span>
                        {m.joinedAt ? ` • Joined ${formatMessageTime(m.joinedAt)}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {m.role === "OWNER" ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">
                        <CrownIcon className="size-2.5" /> Owner
                      </span>
                    ) : m.role === "ADMIN" ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                        <ShieldIcon className="size-2.5" /> Admin
                      </span>
                    ) : null}

                    {!isMe && isOwner && m.role !== "OWNER" ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updateMemberRole(
                              activeConversation.id,
                              m._id,
                              m.role === "ADMIN" ? "MEMBER" : "ADMIN",
                            )
                          }
                          className="rounded px-1 py-0.5 text-[10px] text-accent hover:bg-background"
                          title={m.role === "ADMIN" ? "Demote" : "Promote to Admin"}
                        >
                          {m.role === "ADMIN" ? "Demote" : "Admin"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Transfer ownership to ${m.fullName}?`)) {
                              transferOwnership(activeConversation.id, m._id);
                            }
                          }}
                          className="rounded px-1 py-0.5 text-[10px] text-amber-500 hover:bg-background"
                          title="Transfer ownership"
                        >
                          Owner
                        </button>
                      </>
                    ) : null}

                    {!isMe &&
                    ((isOwner && m.role !== "OWNER") ||
                      (isAdminOrOwner && m.role === "MEMBER")) ? (
                      <button
                        type="button"
                        onClick={() => removeGroupMember(activeConversation.id, m._id)}
                        className="rounded px-1 py-0.5 text-[10px] text-danger hover:bg-background"
                        title="Remove member"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Invitations */}
        {canInvite ? (
          <div className="space-y-2 rounded-xl border border-border bg-surface/50 p-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Invite Links
              </p>
              <Button variant="ghost" size="sm" onPress={handleCreateInvite}>
                <LinkIcon className="size-3.5" /> New Link
              </Button>
            </div>

            {latestInviteUrl ? (
              <div className="flex items-center gap-1.5 rounded-lg bg-background p-1.5 text-[11px]">
                <span className="min-w-0 flex-1 truncate">{latestInviteUrl}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(latestInviteUrl);
                    toast.success("Copied");
                  }}
                  aria-label="Copy invitation link"
                >
                  <CopyIcon className="size-3.5 text-accent" />
                </button>
              </div>
            ) : null}

            {isAdminOrOwner && groupInvitations.length > 0 ? (
              <div className="space-y-1">
                {groupInvitations.map((inv) => (
                  <div
                    key={inv._id}
                    className="flex items-center justify-between text-[11px] text-muted"
                  >
                    <span>
                      Uses: {inv.useCount}
                      {inv.maxUses ? `/${inv.maxUses}` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => revokeGroupInvitation(activeConversation.id, inv._id)}
                      className="text-danger hover:underline"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Join Requests */}
        {isAdminOrOwner && groupJoinRequests.length > 0 ? (
          <div className="space-y-2 rounded-xl border border-border bg-surface/50 p-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Join Requests ({groupJoinRequests.length})
            </p>
            <div className="space-y-1.5">
              {groupJoinRequests.map((reqItem) => (
                <div
                  key={reqItem._id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-background px-2 py-1.5 text-xs"
                >
                  <span className="truncate font-medium">
                    {reqItem.userId?.fullName || "User"}
                  </span>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      aria-label="Approve request"
                      onClick={() =>
                        reviewJoinRequest(activeConversation.id, reqItem._id, "APPROVE")
                      }
                      className="rounded bg-success/15 p-1 text-success"
                    >
                      <CheckIcon className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Reject request"
                      onClick={() =>
                        reviewJoinRequest(activeConversation.id, reqItem._id, "REJECT")
                      }
                      className="rounded bg-danger/15 p-1 text-danger"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Settings */}
        {isAdminOrOwner ? (
          <div className="space-y-2 rounded-xl border border-border bg-surface/50 p-2.5 text-xs">
            <p className="font-semibold uppercase tracking-wide text-muted">Group Settings</p>
            <label className="flex items-center justify-between gap-2">
              <span>Allow member messages</span>
              <input
                type="checkbox"
                checked={settings.allowMemberMessages !== false}
                onChange={(e) => handleToggleSetting("allowMemberMessages", e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>Allow member invites</span>
              <input
                type="checkbox"
                checked={Boolean(settings.allowMemberInvites)}
                onChange={(e) => handleToggleSetting("allowMemberInvites", e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span>Require join approval</span>
              <input
                type="checkbox"
                checked={Boolean(settings.requireApproval)}
                onChange={(e) => handleToggleSetting("requireApproval", e.target.checked)}
              />
            </label>
          </div>
        ) : null}

        {/* Actions */}
        <div className="space-y-2 border-t border-border pt-3">
          {!isOwner ? (
            <Button variant="ghost" fullWidth size="sm" onPress={handleConfirmLeave}>
              <LogOutIcon className="size-4 text-danger" />
              <span className="text-danger">Leave Group</span>
            </Button>
          ) : (
            <Button variant="ghost" fullWidth size="sm" onPress={handleConfirmDelete}>
              <Trash2Icon className="size-4 text-danger" />
              <span className="text-danger">Deactivate Group</span>
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}
