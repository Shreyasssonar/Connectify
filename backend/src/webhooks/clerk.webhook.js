import express from "express";
import { verifyWebhook } from "@clerk/backend/webhooks";
import { deleteUserByClerkId, upsertUserFromClerk } from "../services/user.service.js";

const router = express.Router();

router.post("/", async (req, res) => {
  try {
    const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!signingSecret) {
      res.status(503).json({ message: "Webhook secret is not provided" });
      return;
    }

    const payload = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
    const request = new Request("http://internal/webhooks/clerk", {
      method: "POST",
      headers: new Headers(req.headers),
      body: payload,
    });

    const evt = await verifyWebhook(request, { signingSecret });

    if (evt.type === "user.created" || evt.type === "user.updated") {
      const u = evt.data;

      const email =
        u.email_addresses?.find((e) => e.id === u.primary_email_address_id)?.email_address ??
        u.email_addresses?.[0]?.email_address;

      const fullName =
        [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || email?.split("@")[0];

      const normalizedUsername =
        typeof u.username === "string" && /^[a-z0-9_]{3,30}$/i.test(u.username.trim())
          ? u.username.trim().toLowerCase()
          : undefined;

      await upsertUserFromClerk({
        clerkId: u.id,
        email: email?.toLowerCase(),
        fullName,
        profilePic: u.image_url,
        username: normalizedUsername,
      });
    }

    if (evt.type === "user.deleted") {
      if (evt.data.id) await deleteUserByClerkId(evt.data.id);
    }

    res.status(200).json({ received: true });
  } catch (error) {
    console.error("Error in Clerk webhook:", error);
    res.status(400).json({ message: "Webhook verification failed" });
  }
});

export default router;
