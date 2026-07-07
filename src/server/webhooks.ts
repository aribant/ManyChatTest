import { Router } from "express";
import { config } from "../config.js";
import { handleInbound } from "../services/conversation.js";
import { getAdapter } from "../channels/registry.js";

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
