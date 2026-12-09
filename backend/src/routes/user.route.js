import express from "express";
import {
  blockUser,
  searchUsers,
  unblockUser,
  updateDiscoverySettings,
} from "../controllers/user.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protectRoute);

router.get("/search", searchUsers);
router.patch("/me/discovery", updateDiscoverySettings);
router.post("/:userId/block", blockUser);
router.delete("/:userId/block", unblockUser);

export default router;
