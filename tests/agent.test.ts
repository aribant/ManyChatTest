import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Point at a throwaway DB before any app module (which opens SQLite on import) loads.
process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "flowmind-")), "test.sqlite");
process.env.INGEST_SECRET = "test";

const repo = await import("../src/db/repo.js");
const { runTool } = await import("../src/agent/tools.js");

test("upsertContact is idempotent per channel identity", () => {
  const a = repo.upsertContact("telegram", "123", "Sam");
  const b = repo.upsertContact("telegram", "123");
  assert.equal(a.id, b.id);
  assert.equal(a.name, "Sam");
});

test("knowledge base keyword search ranks relevant articles", () => {
  repo.addKb("Pricing", "Starter is $49 per month.", "price, cost, pricing");
  repo.addKb("Channels", "We support Instagram and WhatsApp.", "channel, instagram");
  const hits = repo.searchKb("how much does pricing cost");
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].title, "Pricing");
});

test("capture_lead tool persists contact fields", () => {
  const c = repo.upsertContact("web", "u1");
  const ctx = { contactId: c.id, events: [] as string[] };
  runTool("capture_lead", { name: "Jo Rivera", email: "jo@acme.com" }, ctx);
  const updated = repo.getContact(c.id)!;
  assert.equal(updated.name, "Jo Rivera");
  assert.equal(updated.email, "jo@acme.com");
  assert.ok(ctx.events.length === 1);
});

test("add_tag and escalate_to_human update contact state", () => {
  const c = repo.upsertContact("web", "u2");
  const ctx = { contactId: c.id, events: [] as string[] };
  runTool("add_tag", { tag: "Hot-Lead" }, ctx);
  runTool("escalate_to_human", { reason: "asked for a person" }, ctx);
  assert.ok(repo.getTags(c.id).includes("hot-lead"));
  assert.equal(repo.getContact(c.id)!.status, "human_handoff");
});

test("search_knowledge_base tool returns article text to the model", () => {
  const ctx = { contactId: "x", events: [] as string[] };
  const out = runTool("search_knowledge_base", { query: "pricing cost" }, ctx);
  assert.match(out, /Starter/);
});
