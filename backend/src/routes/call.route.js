import express from "express";
import { getCallById, getCallHistory, getIceServers } from "../controllers/call.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protectRoute);

router.get("/ice-servers", getIceServers);
router.get("/history", getCallHistory);
router.get("/:callId", getCallById);

export default router;
