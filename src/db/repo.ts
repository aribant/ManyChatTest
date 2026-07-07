import { randomUUID } from "node:crypto";
import { db } from "./schema.js";

export interface Contact {
  id: string;
  channel: string;
  channel_user_id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  attributes: string;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  contact_id: string;
  channel: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  meta: string;
  created_at: string;
}

/** Find an existing contact by channel identity, or create one. */
export function upsertContact(channel: string, channelUserId: string, name?: string): Contact {
  const existing = db
    .prepare("SELECT * FROM contacts WHERE channel = ? AND channel_user_id = ?")
    .get(channel, channelUserId) as Contact | undefined;
  if (existing) return existing;

  const id = randomUUID();
  db.prepare(
    `INSERT INTO contacts (id, channel, channel_user_id, name) VALUES (?, ?, ?, ?)`,
  ).run(id, channel, channelUserId, name ?? null);
  return db.prepare("SELECT * FROM contacts WHERE id = ?").get(id) as Contact;
}

export function findContactByChannel(
  channel: string,
  channelUserId: string,
): Contact | undefined {
  return db
    .prepare("SELECT * FROM contacts WHERE channel = ? AND channel_user_id = ?")
    .get(channel, channelUserId) as Contact | undefined;
}

export function getContact(id: string): Contact | undefined {
  return db.prepare("SELECT * FROM contacts WHERE id = ?").get(id) as Contact | undefined;
}

export function listContacts(): Contact[] {
  return db.prepare("SELECT * FROM contacts ORDER BY updated_at DESC").all() as Contact[];
}

export function updateContactFields(
  id: string,
  fields: Partial<Pick<Contact, "name" | "email" | "phone" | "status">>,
): void {
  const keys = Object.keys(fields);
  if (keys.length === 0) return;
  const set = keys.map((k) => `${k} = @${k}`).join(", ");
  db.prepare(
    `UPDATE contacts SET ${set}, updated_at = datetime('now') WHERE id = @id`,
  ).run({ id, ...fields });
}

export function mergeAttributes(id: string, patch: Record<string, unknown>): void {
  const c = getContact(id);
  if (!c) return;
  const attrs = { ...JSON.parse(c.attributes), ...patch };
  db.prepare(
    "UPDATE contacts SET attributes = ?, updated_at = datetime('now') WHERE id = ?",
  ).run(JSON.stringify(attrs), id);
}

export function addTag(contactId: string, name: string): void {
  const norm = name.trim().toLowerCase();
  if (!norm) return;
  db.prepare("INSERT OR IGNORE INTO tags (name) VALUES (?)").run(norm);
  const tag = db.prepare("SELECT id FROM tags WHERE name = ?").get(norm) as { id: number };
  db.prepare("INSERT OR IGNORE INTO contact_tags (contact_id, tag_id) VALUES (?, ?)").run(
    contactId,
    tag.id,
  );
}

export function getTags(contactId: string): string[] {
  return (
    db
      .prepare(
        `SELECT t.name FROM tags t JOIN contact_tags ct ON ct.tag_id = t.id WHERE ct.contact_id = ? ORDER BY t.name`,
      )
      .all(contactId) as { name: string }[]
  ).map((r) => r.name);
}

/** Get the open conversation for a contact, or start a new one. */
export function getOrCreateConversation(contactId: string, channel: string): Conversation {
  const open = db
    .prepare(
      "SELECT * FROM conversations WHERE contact_id = ? AND status = 'open' ORDER BY created_at DESC LIMIT 1",
    )
    .get(contactId) as Conversation | undefined;
  if (open) return open;

  const id = randomUUID();
  db.prepare(
    "INSERT INTO conversations (id, contact_id, channel) VALUES (?, ?, ?)",
  ).run(id, contactId, channel);
  return db.prepare("SELECT * FROM conversations WHERE id = ?").get(id) as Conversation;
}

export function listConversations(): (Conversation & { contact_name: string | null; channel: string; last_at: string })[] {
  return db
    .prepare(
      `SELECT c.*, ct.name AS contact_name,
              (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_at
       FROM conversations c JOIN contacts ct ON ct.id = c.contact_id
       ORDER BY COALESCE(last_at, c.created_at) DESC`,
    )
    .all() as any;
}

export function addMessage(
  conversationId: string,
  role: string,
  content: string,
  meta: Record<string, unknown> = {},
): Message {
  const id = randomUUID();
  db.prepare(
    "INSERT INTO messages (id, conversation_id, role, content, meta) VALUES (?, ?, ?, ?, ?)",
  ).run(id, conversationId, role, content, JSON.stringify(meta));
  db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(
    conversationId,
  );
  return db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as Message;
}

export function getMessages(conversationId: string, limit = 100): Message[] {
  return db
    .prepare(
      "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT ?",
    )
    .all(conversationId, limit) as Message[];
}

// ---- Knowledge base ----
export interface KbArticle {
  id: number;
  title: string;
  body: string;
  keywords: string;
  created_at: string;
}

export function listKb(): KbArticle[] {
  return db.prepare("SELECT * FROM kb_articles ORDER BY id DESC").all() as KbArticle[];
}

export function addKb(title: string, body: string, keywords = ""): KbArticle {
  const info = db
    .prepare("INSERT INTO kb_articles (title, body, keywords) VALUES (?, ?, ?)")
    .run(title, body, keywords);
  return db
    .prepare("SELECT * FROM kb_articles WHERE id = ?")
    .get(info.lastInsertRowid) as KbArticle;
}

export function deleteKb(id: number): void {
  db.prepare("DELETE FROM kb_articles WHERE id = ?").run(id);
}

/** Lightweight keyword relevance search over the KB (no external vector DB needed). */
export function searchKb(query: string, limit = 3): KbArticle[] {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
  const all = listKb();
  const scored = all.map((a) => {
    const hay = `${a.title} ${a.keywords} ${a.body}`.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (hay.includes(t)) score += hay.split(t).length - 1;
    }
    return { a, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((s) => s.a);
}

// ---- Meetings ----
export function bookMeeting(contactId: string, startsAt: string, topic: string): void {
  db.prepare("INSERT INTO meetings (contact_id, starts_at, topic) VALUES (?, ?, ?)").run(
    contactId,
    startsAt,
    topic,
  );
}

export function listMeetings(): any[] {
  return db
    .prepare(
      `SELECT m.*, c.name AS contact_name FROM meetings m JOIN contacts c ON c.id = m.contact_id ORDER BY m.starts_at DESC`,
    )
    .all();
}

// ---- Bot settings ----
export interface BotSettings {
  persona: string;
  goals: string;
  guardrails: string;
}

export function getBotSettings(): BotSettings {
  return db.prepare("SELECT persona, goals, guardrails FROM bot_settings WHERE id = 1").get() as BotSettings;
}

export function updateBotSettings(s: BotSettings): void {
  db.prepare(
    "UPDATE bot_settings SET persona = ?, goals = ?, guardrails = ?, updated_at = datetime('now') WHERE id = 1",
  ).run(s.persona, s.goals, s.guardrails);
}

export function contactSnapshot(contactId: string) {
  const c = getContact(contactId)!;
  return {
    id: c.id,
    channel: c.channel,
    name: c.name,
    email: c.email,
    phone: c.phone,
    status: c.status,
    attributes: JSON.parse(c.attributes),
    tags: getTags(contactId),
  };
}
