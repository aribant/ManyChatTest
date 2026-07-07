import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Isolated DB (instagram.ts pulls config, and the channel module graph touches the DB).
process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), "flowmind-ig-")), "test.sqlite");
process.env.INGEST_SECRET = "test";
process.env.META_APP_SECRET = "shhh-app-secret";

const { verifyMetaSignature, parseInstagramWebhook } = await import(
  "../src/channels/instagram.js"
);

const SECRET = "shhh-app-secret";
const sign = (body: Buffer) =>
  "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex");

test("verifyMetaSignature accepts a correctly signed payload", () => {
  const body = Buffer.from(JSON.stringify({ object: "instagram", entry: [] }));
  assert.equal(verifyMetaSignature(body, sign(body), SECRET), true);
});

test("verifyMetaSignature rejects tampered bodies, bad schemes, and missing input", () => {
  const body = Buffer.from(`{"a":1}`);
  const sig = sign(body);
  assert.equal(verifyMetaSignature(Buffer.from(`{"a":2}`), sig, SECRET), false);
  assert.equal(verifyMetaSignature(body, "sha1=deadbeef", SECRET), false);
  assert.equal(verifyMetaSignature(body, undefined, SECRET), false);
  assert.equal(verifyMetaSignature(undefined, sig, SECRET), false);
  assert.equal(verifyMetaSignature(body, sig, ""), false);
  assert.equal(verifyMetaSignature(body, "sha256=" + "0".repeat(64), SECRET), false);
});

test("parseInstagramWebhook extracts text messages", () => {
  const msgs = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        id: "17841400000000000",
        messaging: [
          {
            sender: { id: "889900" },
            recipient: { id: "17841400000000000" },
            message: { mid: "m1", text: "do you ship to Canada?" },
          },
        ],
      },
    ],
  });
  assert.equal(msgs.length, 1);
  assert.deepEqual(msgs[0], {
    channel: "instagram",
    channelUserId: "889900",
    text: "do you ship to Canada?",
  });
});

test("parseInstagramWebhook skips echoes and represents attachments", () => {
  const msgs = parseInstagramWebhook({
    object: "instagram",
    entry: [
      {
        messaging: [
          { sender: { id: "1" }, message: { mid: "m1", text: "our own reply", is_echo: true } },
          { sender: { id: "2" }, message: { mid: "m2", attachments: [{ type: "image" }] } },
          { sender: { id: "3" }, read: { mid: "m0" } }, // read receipt — no message
        ],
      },
    ],
  });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].channelUserId, "2");
  assert.match(msgs[0].text, /attachment: image/);
});

test("parseInstagramWebhook ignores non-instagram objects and malformed bodies", () => {
  assert.deepEqual(parseInstagramWebhook({ object: "page", entry: [] }), []);
  assert.deepEqual(parseInstagramWebhook(null), []);
  assert.deepEqual(parseInstagramWebhook({ object: "instagram" }), []);
});
