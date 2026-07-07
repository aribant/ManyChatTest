import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "../config.js";

mkdirSync(dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS contacts (
  id            TEXT PRIMARY KEY,
  channel       TEXT NOT NULL,
  channel_user_id TEXT NOT NULL,
  name          TEXT,
  email         TEXT,
  phone         TEXT,
  status        TEXT NOT NULL DEFAULT 'active',   -- active | human_handoff | resolved
  attributes    TEXT NOT NULL DEFAULT '{}',       -- JSON blob of captured fields
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (channel, channel_user_id)
);

CREATE TABLE IF NOT EXISTS tags (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS contact_tags (
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tag_id     INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (contact_id, tag_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id          TEXT PRIMARY KEY,
  contact_id  TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  channel     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',       -- open | closed
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,                  -- user | assistant | tool | system
  content         TEXT NOT NULL,
  meta            TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS kb_articles (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  keywords   TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meetings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_id  TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  starts_at   TEXT NOT NULL,
  topic       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bot_settings (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  persona      TEXT NOT NULL,
  goals        TEXT NOT NULL,
  guardrails   TEXT NOT NULL,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_conv_contact ON conversations(contact_id);
`);

// Seed the single bot persona row if absent.
const hasSettings = db.prepare("SELECT 1 FROM bot_settings WHERE id = 1").get();
if (!hasSettings) {
  db.prepare(
    `INSERT INTO bot_settings (id, persona, goals, guardrails) VALUES (1, ?, ?, ?)`,
  ).run(
    "You are Aria, the friendly AI concierge for a company. You are warm, concise, and genuinely helpful.",
    "Understand what the visitor needs. Answer their questions using the knowledge base. Qualify potential customers by capturing their name, email, and what they're interested in. Offer to book a meeting when there is real buying intent.",
    "Never invent facts, prices, or availability — if the knowledge base doesn't cover it, say you'll check with a human. Never be pushy. If the person is upset or explicitly asks for a person, hand off to a human immediately.",
  );
}
