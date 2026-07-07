import { Router } from "express";
import * as repo from "../db/repo.js";
import { db } from "../db/schema.js";
import { sendHumanReply } from "../services/conversation.js";
import { getAdapter } from "../channels/registry.js";
import { handleInbound } from "../services/conversation.js";

export const api = Router();

// ---- Conversations & inbox ----
api.get("/conversations", (_req, res) => {
  res.json(repo.listConversations());
});

api.get("/conversations/:id", (req, res) => {
  const messages = repo.getMessages(req.params.id);
  const conv = db
    .prepare("SELECT * FROM conversations WHERE id = ?")
    .get(req.params.id) as { contact_id: string } | undefined;
  if (!conv) return res.status(404).json({ error: "not found" });
  res.json({
    contact: repo.contactSnapshot(conv.contact_id),
    messages: messages.map((m) => ({ ...m, meta: JSON.parse(m.meta) })),
  });
});

// Human agent replies into a conversation; delivered over the channel if possible.
api.post("/conversations/:id/reply", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text) return res.status(400).json({ error: "text required" });
  const conv = db
    .prepare("SELECT * FROM conversations WHERE id = ?")
    .get(req.params.id) as { contact_id: string } | undefined;
  if (!conv) return res.status(404).json({ error: "not found" });
  await sendHumanReply(req.params.id, text);
  const contact = repo.getContact(conv.contact_id)!;
  await getAdapter(contact.channel)?.send(contact.channel_user_id, text);
  res.json({ ok: true });
});

// Toggle a conversation back to the bot (resolve a human handoff).
api.post("/conversations/:id/return-to-bot", (req, res) => {
  const conv = db
    .prepare("SELECT * FROM conversations WHERE id = ?")
    .get(req.params.id) as { contact_id: string } | undefined;
  if (!conv) return res.status(404).json({ error: "not found" });
  repo.updateContactFields(conv.contact_id, { status: "active" });
  res.json({ ok: true });
});

// ---- Contacts / CRM ----
api.get("/contacts", (_req, res) => {
  res.json(repo.listContacts().map((c) => repo.contactSnapshot(c.id)));
});

// ---- Knowledge base ----
api.get("/kb", (_req, res) => res.json(repo.listKb()));
api.post("/kb", (req, res) => {
  const { title, body, keywords } = req.body ?? {};
  if (!title || !body) return res.status(400).json({ error: "title and body required" });
  res.json(repo.addKb(String(title), String(body), String(keywords ?? "")));
});
api.delete("/kb/:id", (req, res) => {
  repo.deleteKb(Number(req.params.id));
  res.json({ ok: true });
});

// ---- Meetings ----
api.get("/meetings", (_req, res) => res.json(repo.listMeetings()));

// ---- Bot settings (persona / goals / guardrails) ----
api.get("/settings", (_req, res) => res.json(repo.getBotSettings()));
api.put("/settings", (req, res) => {
  const { persona, goals, guardrails } = req.body ?? {};
  if (!persona || !goals || !guardrails) {
    return res.status(400).json({ error: "persona, goals and guardrails required" });
  }
  repo.updateBotSettings({ persona, goals, guardrails });
  res.json({ ok: true });
});

// ---- Broadcasts: message a tag segment ----
api.post("/broadcast", async (req, res) => {
  const { tag, text } = req.body ?? {};
  if (!tag || !text) return res.status(400).json({ error: "tag and text required" });
  const rows = db
    .prepare(
      `SELECT c.* FROM contacts c
       JOIN contact_tags ct ON ct.contact_id = c.id
       JOIN tags t ON t.id = ct.tag_id
       WHERE t.name = ?`,
    )
    .all(String(tag).toLowerCase()) as repo.Contact[];

  let delivered = 0;
  for (const c of rows) {
    const adapter = getAdapter(c.channel);
    const conv = repo.getOrCreateConversation(c.id, c.channel);
    repo.addMessage(conv.id, "assistant", String(text), { broadcast: tag });
    if (adapter) {
      await adapter.send(c.channel_user_id, String(text));
      delivered++;
    }
  }
  res.json({ matched: rows.length, delivered });
});

// ---- Playground: talk to the bot from the dashboard ----
api.post("/playground", async (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  const userId = String(req.body?.user_id ?? "playground-user");
  if (!text) return res.status(400).json({ error: "text required" });
  const result = await handleInbound({
    channel: "playground",
    channelUserId: userId,
    name: "Playground Visitor",
    text,
  });
  res.json(result);
});

// ---- Simple metrics ----
api.get("/stats", (_req, res) => {
  const one = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  res.json({
    contacts: one("SELECT COUNT(*) n FROM contacts"),
    conversations: one("SELECT COUNT(*) n FROM conversations"),
    messages: one("SELECT COUNT(*) n FROM messages"),
    handoffs: one("SELECT COUNT(*) n FROM contacts WHERE status = 'human_handoff'"),
    meetings: one("SELECT COUNT(*) n FROM meetings"),
    kb: one("SELECT COUNT(*) n FROM kb_articles"),
  });
});
