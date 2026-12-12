import { Avatar, Button } from "@heroui/react";
import { useAuth, useClerk } from "@clerk/react";
import { UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios";
import { useChatStore } from "../store/useChatStore";
import { getInitials } from "../hooks/useSelectedConversation";
import PageLoader from "../components/PageLoader";

export default function GroupInvitationPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { isSignedIn, isLoaded } = useAuth();
  const clerk = useClerk();
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const getConversations = useChatStore((state) => state.getConversations);

  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadPreview() {
      setLoading(true);
      setError("");
      try {
        const res = await axiosInstance.get(`/group-invitations/${token}`);
        if (!cancelled) setPreview(res.data);
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || "This invitation link is invalid or expired.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (token) loadPreview();
    return () => {
      cancelled = true;
    };
  }, [token, isSignedIn]);

  if (!isLoaded || loading) return <PageLoader />;

  const handleJoin = async () => {
    if (!isSignedIn) {
      sessionStorage.setItem("pendingInvitePath", `/invite/${token}`);
      clerk.openSignIn({
        fallbackRedirectUrl: `/invite/${token}`,
        forceRedirectUrl: `/invite/${token}`,
      });
      return;
    }

    setJoining(true);
    try {
      const res = await axiosInstance.post(`/group-invitations/${token}/join`);
      if (res.data?.pendingApproval) {
        toast.success("Join request sent for admin approval");
        setPreview((prev) => (prev ? { ...prev, pendingRequest: true } : prev));
        return;
      }

      if (res.data?.group?._id) {
        await getConversations();
        setActiveConversationId(res.data.group._id);
        toast.success(`Joined "${res.data.group.name}"`);
        navigate("/");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to join group");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="ca-aurora-canvas flex min-h-dvh items-center justify-center p-4 text-[var(--ca-text-primary)]">
      <div className="ca-glass-elevated w-full max-w-md rounded-3xl p-7 text-center">
        {error ? (
          <>
            <UsersIcon className="mx-auto mb-3 size-10 text-muted" />
            <h1 className="text-lg font-semibold">Invitation Unavailable</h1>
            <p className="mt-1 text-sm text-muted">{error}</p>
            <Button
              className="ca-btn-gradient mt-5 rounded-xl font-semibold"
              variant="primary"
              onPress={() => navigate("/")}
            >
              Go to Connectify
            </Button>
          </>
        ) : preview?.group ? (
          <>
            <Avatar className="mx-auto mb-3 size-16">
              <Avatar.Image alt={preview.group.name} src={preview.group.avatar} />
              <Avatar.Fallback className="text-lg font-semibold">
                {getInitials(preview.group.name)}
              </Avatar.Fallback>
            </Avatar>
            <h1 className="text-xl font-bold">{preview.group.name}</h1>
            {preview.group.description ? (
              <p className="mt-1 text-sm text-muted">{preview.group.description}</p>
            ) : null}
            <p className="mt-2 text-xs text-muted">{preview.group.memberCount} members</p>

            <div className="mt-6 space-y-2">
              {preview.alreadyMember ? (
                <Button
                  variant="primary"
                  fullWidth
                  className="ca-btn-gradient rounded-xl font-semibold"
                  onPress={() => {
                    setActiveConversationId(preview.group._id);
                    navigate("/");
                  }}
                >
                  Open Group Chat
                </Button>
              ) : preview.pendingRequest ? (
                <Button variant="secondary" fullWidth isDisabled>
                  Pending Admin Approval
                </Button>
              ) : (
                <Button
                  variant="primary"
                  fullWidth
                  isDisabled={joining}
                  onPress={handleJoin}
                >
                  {!isSignedIn
                    ? "Sign in to Join Group"
                    : preview.group.requireApproval
                      ? joining
                        ? "Requesting..."
                        : "Request to Join"
                      : joining
                        ? "Joining..."
                        : "Join Group"}
                </Button>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
