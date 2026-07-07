import { createHmac, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import type { ChannelAdapter, InboundMessage } from "./types.js";

/**
 * Instagram DM adapter — official Meta Graph API ("Instagram API with Instagram
 * Login"). Sends via POST {IG_GRAPH_BASE}/me/messages; inbound arrives on the
 * /webhooks/instagram endpoint (see server/webhooks.ts).
 */

// Instagram rejects text messages longer than 1000 chars — chunk on send.
const IG_TEXT_LIMIT = 1000;

function chunkText(text: string, limit = IG_TEXT_LIMIT): string[] {
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    // Prefer breaking at a newline or space near the limit.
    let cut = rest.lastIndexOf("\n", limit);
    if (cut < limit * 0.5) cut = rest.lastIndexOf(" ", limit);
    if (cut < limit * 0.5) cut = limit;
    chunks.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export const instagramAdapter: ChannelAdapter = {
  name: "instagram",
  async send(channelUserId: string, text: string): Promise<void> {
    if (!config.igAccessToken) {
      console.warn("[instagram] IG_ACCESS_TOKEN not set — cannot send");
      return;
    }
    for (const chunk of chunkText(text)) {
      const res = await fetch(`${config.igGraphBase}/me/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.igAccessToken}`,
        },
        body: JSON.stringify({
          recipient: { id: channelUserId },
          message: { text: chunk },
        }),
      });
      if (!res.ok) {
        // Common causes: 24-hour messaging window expired, token expired/missing scope.
        console.error("[instagram] send failed:", res.status, await res.text());
        return;
      }
    }
  },
};

/**
 * Verify Meta's X-Hub-Signature-256 header against the raw request body.
 * Constant-time comparison; returns false on any malformed input.
 */
export function verifyMetaSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  appSecret: string,
): boolean {
  if (!rawBody || !signatureHeader || !appSecret) return false;
  const [scheme, theirs] = signatureHeader.split("=");
  if (scheme !== "sha256" || !theirs) return false;
  const ours = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(ours, "utf8");
  const b = Buffer.from(theirs, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Parse an Instagram webhook delivery into normalized inbound messages.
 * Skips echoes (messages our own account sent) and represents attachments as
 * placeholder text so the agent can still respond sensibly.
 */
export function parseInstagramWebhook(body: any): InboundMessage[] {
  const out: InboundMessage[] = [];
  if (body?.object !== "instagram" || !Array.isArray(body.entry)) return out;

  for (const entry of body.entry) {
    for (const event of entry.messaging ?? []) {
      const msg = event.message;
      if (!msg || msg.is_echo) continue;
      const senderId = event.sender?.id;
      if (!senderId) continue;

      let text: string | undefined = msg.text;
      if (!text && Array.isArray(msg.attachments) && msg.attachments.length > 0) {
        const kinds = msg.attachments.map((a: any) => a?.type ?? "attachment").join(", ");
        text = `[the visitor sent an attachment: ${kinds}]`;
      }
      if (!text) continue;

      out.push({ channel: "instagram", channelUserId: String(senderId), text });
    }
  }
  return out;
}

/**
 * Best-effort profile lookup so contacts get a real name instead of an IGSID.
 * Failures are swallowed — a missing name never blocks the conversation.
 */
export async function fetchInstagramProfile(
  igsid: string,
): Promise<{ name?: string; username?: string }> {
  if (!config.igAccessToken) return {};
  try {
    const res = await fetch(
      `${config.igGraphBase}/${encodeURIComponent(igsid)}?fields=name,username`,
      { headers: { Authorization: `Bearer ${config.igAccessToken}` } },
    );
    if (!res.ok) return {};
    const data = (await res.json()) as { name?: string; username?: string };
    return { name: data.name, username: data.username };
  } catch {
    return {};
  }
}
