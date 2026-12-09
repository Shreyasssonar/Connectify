import express from "express";
import {
  createOrGetDirectConversation,
  getConversationById,
  getConversationMessages,
  getConversations,
  sendConversationMessage,
} from "../controllers/conversation.controller.js";
import {
  deleteMessage,
  editMessage,
  forwardMessage,
  getPinnedMessages,
  markConversationRead,
  pinMessage,
  reactToMessage,
  removeReaction,
  searchMessages,
  unpinMessage,
} from "../controllers/messageActions.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

const router = express.Router();

router.use(protectRoute);

router.get("/", getConversations);
router.get("/search", searchMessages);
router.post("/direct/:userId", createOrGetDirectConversation);

router.get("/:conversationId", getConversationById);
router.post("/:conversationId/read", markConversationRead);

router.get("/:conversationId/messages", getConversationMessages);
router.post("/:conversationId/messages", upload.single("media"), sendConversationMessage);
router.patch("/:conversationId/messages/:messageId", editMessage);
router.delete("/:conversationId/messages/:messageId", deleteMessage);
router.post("/:conversationId/messages/:messageId/reactions", reactToMessage);
router.delete("/:conversationId/messages/:messageId/reactions", removeReaction);
router.post("/:conversationId/messages/:messageId/forward", forwardMessage);

router.get("/:conversationId/pins", getPinnedMessages);
router.post("/:conversationId/pins/:messageId", pinMessage);
router.delete("/:conversationId/pins/:messageId", unpinMessage);

export default router;
