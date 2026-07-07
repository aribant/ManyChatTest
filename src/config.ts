import "dotenv/config";

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing required env var: ${name}`);
  return v;
}

export const config = {
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  agentModel: process.env.AGENT_MODEL ?? "claude-opus-4-8",
  agentEffort: (process.env.AGENT_EFFORT ?? "medium") as
    | "low"
    | "medium"
    | "high"
    | "max",
  port: Number(process.env.PORT ?? 3000),
  publicUrl: (process.env.PUBLIC_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  databasePath: process.env.DATABASE_PATH ?? "./data/flowmind.sqlite",
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN ?? "",
  ingestSecret: required("INGEST_SECRET", "change-me"),

  // ---- Instagram (Meta Graph API) ----
  // Access token for the professional IG account (Instagram API with Instagram Login,
  // or a Page-linked token). Used for sending DMs and profile lookups.
  igAccessToken: process.env.IG_ACCESS_TOKEN ?? "",
  // The verify token you choose in the Meta App Dashboard webhook config.
  igVerifyToken: process.env.IG_VERIFY_TOKEN ?? "",
  // Meta App Secret — used to validate X-Hub-Signature-256 on webhook deliveries.
  metaAppSecret: process.env.META_APP_SECRET ?? "",
  igGraphBase: process.env.IG_GRAPH_BASE ?? "https://graph.instagram.com/v23.0",
};

export type AppConfig = typeof config;
