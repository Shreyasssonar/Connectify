import express from "express";
import {
  addGroupMembers,
  createGroup,
  deleteGroup,
  getGroup,
  getGroupMembers,
  leaveGroup,
  removeGroupMember,
  transferOwnership,
  updateGroup,
  updateMemberRole,
} from "../controllers/group.controller.js";
import {
  createGroupInvitation,
  createJoinRequest,
  getGroupInvitations,
  getJoinRequests,
  reviewJoinRequest,
  revokeGroupInvitation,
} from "../controllers/groupInvitation.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

const router = express.Router();

router.use(protectRoute);

router.post("/", upload.single("avatar"), createGroup);
router.get("/:groupId", getGroup);
router.patch("/:groupId", upload.single("avatar"), updateGroup);
router.delete("/:groupId", deleteGroup);

router.get("/:groupId/members", getGroupMembers);
router.post("/:groupId/members", addGroupMembers);
router.delete("/:groupId/members/:userId", removeGroupMember);
router.patch("/:groupId/members/:userId/role", updateMemberRole);

router.post("/:groupId/leave", leaveGroup);
router.post("/:groupId/transfer-ownership", transferOwnership);

router.post("/:groupId/invitations", createGroupInvitation);
router.get("/:groupId/invitations", getGroupInvitations);
router.delete("/:groupId/invitations/:invitationId", revokeGroupInvitation);

router.post("/:groupId/join-requests", createJoinRequest);
router.get("/:groupId/join-requests", getJoinRequests);
router.patch("/:groupId/join-requests/:requestId", reviewJoinRequest);

export default router;
