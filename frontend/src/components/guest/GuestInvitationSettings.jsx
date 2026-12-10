import { Button } from "@heroui/react";
import { CopyIcon, LinkIcon, Trash2Icon } from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { axiosInstance } from "../../lib/axios";

export function GuestInvitationSettings({ meeting, onUpdated }) {
  const [invitations, setInvitations] = useState([]);
  const [latestUrl, setLatestUrl] = useState("");
  const [overrideSettings, setOverrideSettings] = useState(null);
  const settings = overrideSettings ?? (meeting?.settings || {});

  const loadInvitations = async () => {
    try {
      const res = await axiosInstance.get(`/meetings/${meeting._id}/guest-invitations`);
      setInvitations(res.data?.invitations || []);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!meeting?._id) return;
    let cancelled = false;
    axiosInstance
      .get(`/meetings/${meeting._id}/guest-invitations`)
      .then((res) => {
        if (!cancelled) setInvitations(res.data?.invitations || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [meeting?._id]);

  const handleGenerateLink = async () => {
    try {
      const res = await axiosInstance.post(`/meetings/${meeting._id}/guest-invitations`, {
        expiresInHours: 168,
      });
      const url = res.data.shareUrl || `${window.location.origin}/guest/join/${res.data.token}`;
      setLatestUrl(url);
      navigator.clipboard?.writeText(url);
      toast.success("Guest invitation link copied");
      loadInvitations();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to create guest link");
    }
  };

  const handleRevoke = async (invitationId) => {
    try {
      await axiosInstance.delete(`/meetings/${meeting._id}/guest-invitations/${invitationId}`);
      toast.success("Guest invitation revoked");
      loadInvitations();
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to revoke invitation");
    }
  };

  const handleToggleSetting = async (key, value) => {
    try {
      const res = await axiosInstance.patch(`/meetings/${meeting._id}/guest-settings`, {
        [key]: value,
      });
      setOverrideSettings(res.data.settings);
      onUpdated?.();
      toast.success("Guest settings updated");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update settings");
    }
  };

  const toggles = [
    { key: "allowGuestJoining", label: "Allow guest joining" },
    { key: "requireHostApproval", label: "Require waiting-room approval" },
    { key: "allowGuestChat", label: "Allow guest chat" },
    { key: "allowGuestMicrophone", label: "Allow guest microphone" },
    { key: "allowGuestCamera", label: "Allow guest camera" },
    { key: "allowGuestScreenSharing", label: "Allow guest screen sharing" },
  ];

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface/60 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold uppercase tracking-wide text-muted">
          Guest Invitations & Policies
        </h3>
        <Button variant="secondary" size="sm" onPress={handleGenerateLink}>
          <LinkIcon className="size-3.5" /> Generate Guest Link
        </Button>
      </div>

      {latestUrl ? (
        <div className="flex items-center gap-2 rounded-xl bg-background px-3 py-2">
          <span className="min-w-0 flex-1 truncate">{latestUrl}</span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(latestUrl);
              toast.success("Copied");
            }}
            aria-label="Copy guest link"
          >
            <CopyIcon className="size-3.5 text-accent" />
          </button>
        </div>
      ) : null}

      {invitations.length > 0 ? (
        <div className="space-y-1.5">
          {invitations.map((inv) => (
            <div
              key={inv._id}
              className="flex items-center justify-between rounded-xl bg-background px-3 py-1.5 text-muted"
            >
              <span>
                Uses: {inv.useCount}
                {inv.maxUses ? `/${inv.maxUses}` : ""} • Expires{" "}
                {new Date(inv.expiresAt).toLocaleDateString()}
              </span>
              <button
                type="button"
                onClick={() => handleRevoke(inv._id)}
                className="inline-flex items-center gap-1 text-danger hover:underline"
              >
                <Trash2Icon className="size-3" /> Revoke
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-2">
        {toggles.map((t) => (
          <label key={t.key} className="flex items-center justify-between gap-2 rounded-lg bg-background px-3 py-2">
            <span>{t.label}</span>
            <input
              type="checkbox"
              checked={Boolean(settings[t.key])}
              onChange={(e) => handleToggleSetting(t.key, e.target.checked)}
            />
          </label>
        ))}
      </div>
    </div>
  );
}
