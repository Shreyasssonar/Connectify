import express from "express";
import cors from "cors";

import "dotenv/config";

import fs from "fs";
import path from "path";

import { clerkMiddleware } from "@clerk/express";

import User from "./models/user.model.js";
import { connectDB } from "./lib/db.js";
import job from "./lib/cron.js";
import { meetingReminderJob } from "./lib/meetingReminders.js";

import clerkWebhook from "./webhooks/clerk.webhook.js";
import { handleLiveKitWebhook } from "./controllers/livekitWebhook.controller.js";
import authRoutes from "./routes/auth.route.js";
import userRoutes from "./routes/user.route.js";
import messageRoutes from "./routes/message.route.js";
import conversationRoutes from "./routes/conversation.route.js";
import groupRoutes from "./routes/group.route.js";
import groupInvitationRoutes from "./routes/groupInvitation.route.js";
import callRoutes from "./routes/call.route.js";
import meetingRoutes from "./routes/meeting.route.js";
import guestMeetingRoutes from "./routes/guestMeeting.route.js";
import livekitRoutes from "./routes/livekit.route.js";
import { app, server } from "./lib/socket.js";

const PORT = process.env.PORT;
const FRONTEND_URL = process.env.FRONTEND_URL;

const publicDir = path.join(process.cwd(), "public");

// it's important that you don't parse the webhook event data, it should be in the raw format
app.use("/api/webhooks/clerk", express.raw({ type: "application/json" }), clerkWebhook);
app.use(
  "/api/webhooks/livekit",
  express.raw({ type: ["application/webhook+json", "application/json"] }),
  handleLiveKitWebhook,
);

app.use(express.json());
app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(clerkMiddleware());

app.get("/health", (req, res) => {
  res.status(200).json({ ok: true });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/groups", groupRoutes);
app.use("/api/group-invitations", groupInvitationRoutes);
app.use("/api/calls", callRoutes);
app.use("/api/meetings", meetingRoutes);
app.use("/api/meetings", livekitRoutes);
app.use("/api/guest-meetings", guestMeetingRoutes);

// if the public directory exists, serve the static files
// this is for the production build
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));

  app.get("/{*any}", (req, res, next) => {
    res.sendFile(path.join(publicDir, "index.html"), (err) => next(err));
  });
}

server.listen(PORT, () => {
  connectDB();
  console.log("Server is up and running on PORT:", PORT);

  if (process.env.NODE_ENV === "production") job.start();
  meetingReminderJob.start();
});
