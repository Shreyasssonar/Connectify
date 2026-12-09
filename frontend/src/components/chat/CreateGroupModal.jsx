import { Avatar, Button, SearchField, TextArea } from "@heroui/react";
import { ImagePlusIcon, UsersIcon, XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useChatStore } from "../../store/useChatStore";
import { getInitials } from "../../hooks/useSelectedConversation";

export function CreateGroupModal() {
  const isCreateGroupOpen = useChatStore((state) => state.isCreateGroupOpen);
  const setCreateGroupOpen = useChatStore((state) => state.setCreateGroupOpen);
  const createGroup = useChatStore((state) => state.createGroup);
  const users = useChatStore((state) => state.users);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef(null);

  if (!isCreateGroupOpen) return null;

  const normalizedQuery = search.trim().toLowerCase();
  const filteredUsers = normalizedQuery
    ? users.filter(
        (u) =>
          u.fullName?.toLowerCase().includes(normalizedQuery) ||
          u.email?.toLowerCase().includes(normalizedQuery),
      )
    : users;

  const selectedUsers = users.filter((u) => selectedIds.includes(u._id));

  const toggleUser = (userId) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const resetAndClose = () => {
    setName("");
    setDescription("");
    setSearch("");
    setSelectedIds([]);
    setAvatarFile(null);
    setAvatarPreview("");
    setCreateGroupOpen(false);
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("name", name.trim());
      if (description.trim()) formData.append("description", description.trim());
      formData.append("memberIds", JSON.stringify(selectedIds));
      if (avatarFile) formData.append("avatar", avatarFile);

      const created = await createGroup(formData);
      if (created) resetAndClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Create group"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-border bg-background p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
          <div className="flex items-center gap-2">
            <UsersIcon className="size-4.5 text-accent" />
            <h2 className="text-base font-semibold">Create Group</h2>
          </div>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close create group modal"
            onPress={resetAndClose}
          >
            <XIcon className="size-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto pr-1">
          <div className="flex items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={handleAvatarChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-border bg-surface hover:border-accent"
              title="Upload group avatar"
            >
              {avatarPreview ? (
                <img src={avatarPreview} alt="Group avatar preview" className="size-full object-cover" />
              ) : (
                <ImagePlusIcon className="size-5 text-muted" />
              )}
            </button>
            <div className="flex-1 space-y-1.5">
              <input
                type="text"
                placeholder="Group name *"
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
              />
            </div>
          </div>

          <TextArea
            fullWidth
            variant="secondary"
            rows={2}
            placeholder="Group description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          {selectedUsers.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedUsers.map((u) => (
                <span
                  key={u._id}
                  className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent"
                >
                  {u.fullName}
                  <button
                    type="button"
                    aria-label={`Remove ${u.fullName}`}
                    onClick={() => toggleUser(u._id)}
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}

          <SearchField aria-label="Search users" value={search} onChange={setSearch}>
            <SearchField.Group>
              <SearchField.SearchIcon />
              <SearchField.Input placeholder="Search users to add..." />
              {search ? <SearchField.ClearButton /> : null}
            </SearchField.Group>
          </SearchField>

          <div className="max-h-48 space-y-1 overflow-y-auto">
            {filteredUsers.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted">No users found.</p>
            ) : (
              filteredUsers.map((u) => {
                const isSelected = selectedIds.includes(u._id);
                return (
                  <button
                    key={u._id}
                    type="button"
                    onClick={() => toggleUser(u._id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm ${
                      isSelected ? "bg-accent-soft text-accent" : "hover:bg-surface"
                    }`}
                  >
                    <Avatar className="size-8 shrink-0">
                      <Avatar.Image alt={u.fullName} src={u.profilePic} />
                      <Avatar.Fallback className="text-xs">{getInitials(u.fullName)}</Avatar.Fallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{u.fullName}</p>
                      <p className="truncate text-xs text-muted">{u.email}</p>
                    </div>
                    <span className="text-xs font-medium">{isSelected ? "Added" : "Add"}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" size="sm" onPress={resetAndClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            isDisabled={!name.trim() || isSubmitting}
            onPress={handleCreate}
          >
            {isSubmitting ? "Creating..." : "Create Group"}
          </Button>
        </div>
      </div>
    </div>
  );
}
