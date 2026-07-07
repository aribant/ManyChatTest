import express from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { config } from "./config.js";
import "./db/schema.js"; // ensure tables exist
import { api } from "./server/api.js";
import { webhooks } from "./server/webhooks.js";
import { registerTelegramWebhook } from "./channels/telegram.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(
  express.json({
    limit: "1mb",
    // Keep the raw bytes so webhook handlers (Instagram/Meta) can verify
    // X-Hub-Signature-256 against the exact payload that was signed.
    verify: (req, _res, buf) => {
      (req as any).rawBody = buf;
    },
  }),
);

app.use("/api", api);
app.use("/webhooks", webhooks);
app.get("/health", (_req, res) => res.json({ ok: true, model: config.agentModel }));

// Dashboard (single-page app).
app.use(express.static(join(__dirname, "public")));

app.listen(config.port, async () => {
  console.log(`\nFlowMind running on ${config.publicUrl}`);
  console.log(`  Dashboard:   ${config.publicUrl}/`);
  console.log(`  Agent model: ${config.agentModel} (effort: ${config.agentEffort})`);
  if (!config.anthropicApiKey) {
    console.log("  ⚠  ANTHROPIC_API_KEY not set — the agent will fail until configured.");
  }
  await registerTelegramWebhook();
});
