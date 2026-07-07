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
};

export type AppConfig = typeof config;
