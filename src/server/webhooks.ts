import { Router } from "express";
import { config } from "../config.js";
import { handleInbound } from "../services/conversation.js";
import { getAdapter } from "../channels/registry.js";
import {
  verifyMetaSignature,
  parseInstagramWebhook,
  fetchInstagramProfile,
} from "../channels/instagram.js";
import * as repo from "../db/repo.js";

export const webhooks = Router();

/**
 * Telegram webhook. Telegram POSTs updates here; we normalize, run the agent,
 * and push the reply back through the Telegram adapter.
 */
webhooks.post("/telegram", async (req, res) => {
  res.sendStatus(200); // ack fast; process async
  try {
    const msg = req.body?.message;
    if (!msg?.text) return;
    const result = await handleInbound({
      channel: "telegram",
      channelUserId: String(msg.chat.id),
      name: [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || undefined,
      text: msg.text,
    });
    if (!result.handledByHuman && result.reply) {
      await getAdapter("telegram")?.send(String(msg.chat.id), result.reply);
    }
  } catch (err) {
    console.error("[telegram webhook] error:", err);
  }
});

/**
 * Instagram webhook verification handshake. Meta sends a GET with
 * hub.mode=subscribe and your verify token; echo hub.challenge to confirm.
 */
webhooks.get("/instagram", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && config.igVerifyToken && token === config.igVerifyToken) {
    return res.status(200).send(String(challenge ?? ""));
  }
  return res.sendStatus(403);
});

/**
 * Instagram webhook deliveries. Every POST is HMAC-verified against the Meta
 * app secret (X-Hub-Signature-256 over the raw body) before processing.
 */
webhooks.post("/instagram", async (req, res) => {
  const rawBody = (req as any).rawBody as Buffer | undefined;
  if (!verifyMetaSignature(rawBody, req.header("x-hub-signature-256"), config.metaAppSecret)) {
    return res.sendStatus(401);
  }
  res.sendStatus(200); // ack within Meta's timeout; process async

  try {
    const inbound = parseInstagramWebhook(req.body);
    for (const msg of inbound) {
      // Enrich brand-new contacts with their IG profile name (best-effort).
      const known = repo.findContactByChannel("instagram", msg.channelUserId);
      if (!known || !known.name) {
        const profile = await fetchInstagramProfile(msg.channelUserId);
        msg.name = profile.name || profile.username || msg.name;
      }

      const result = await handleInbound(msg);
      if (!result.handledByHuman && result.reply) {
        await getAdapter("instagram")?.send(msg.channelUserId, result.reply);
      }
    }
  } catch (err) {
    console.error("[instagram webhook] error:", err);
  }
});

/**
 * Generic inbound endpoint for any channel you relay yourself — Instagram DMs,
 * WhatsApp, Messenger, SMS, live-chat widgets. Your relay posts the normalized
 * message and gets the agent's reply back synchronously in the response, then
 * delivers it on its own platform.
 *
 * Body: { channel, channel_user_id, name?, text }
 * Header: x-flowmind-secret: <INGEST_SECRET>
 */
webhooks.post("/ingest", async (req, res) => {
  if (req.header("x-flowmind-secret") !== config.ingestSecret) {
    return res.status(401).json({ error: "bad secret" });
  }
  const { channel, channel_user_id, name, text } = req.body ?? {};
  if (!channel || !channel_user_id || !text) {
    return res.status(400).json({ error: "channel, channel_user_id and text are required" });
  }
  try {
    const result = await handleInbound({
      channel: String(channel),
      channelUserId: String(channel_user_id),
      name: name ? String(name) : undefined,
      text: String(text),
    });
    return res.json({
      reply: result.reply,
      handled_by_human: result.handledByHuman,
      events: result.events,
      contact_id: result.contactId,
    });
  } catch (err) {
    console.error("[ingest] error:", err);
    return res.status(500).json({ error: "agent failure" });
  }
});
