import { config } from "../config.js";
import type { ChannelAdapter } from "./types.js";

const API = (method: string) =>
  `https://api.telegram.org/bot${config.telegramBotToken}/${method}`;

export const telegramAdapter: ChannelAdapter = {
  name: "telegram",
  async send(channelUserId: string, text: string): Promise<void> {
    if (!config.telegramBotToken) return;
    const res = await fetch(API("sendMessage"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: channelUserId, text }),
    });
    if (!res.ok) {
      console.error("[telegram] sendMessage failed:", res.status, await res.text());
    }
  },
};

/** Point Telegram at our webhook so updates flow in. Called once on boot. */
export async function registerTelegramWebhook(): Promise<void> {
  if (!config.telegramBotToken) {
    console.log("[telegram] no token set — skipping webhook registration");
    return;
  }
  const url = `${config.publicUrl}/webhooks/telegram`;
  const res = await fetch(API("setWebhook"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, allowed_updates: ["message"] }),
  });
  const body = (await res.json()) as { ok: boolean; description?: string };
  if (body.ok) console.log(`[telegram] webhook set to ${url}`);
  else console.error("[telegram] setWebhook failed:", body.description);
}
