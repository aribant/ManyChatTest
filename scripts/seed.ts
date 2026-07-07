import { addKb, listKb } from "../src/db/repo.js";

/** Seed a demo knowledge base so the agent has something to ground answers in. */
const articles = [
  {
    title: "Pricing",
    keywords: "price, cost, plan, pricing, subscription",
    body: "FlowMind has three plans: Starter ($49/mo, 1 channel, 1,000 conversations), Growth ($149/mo, all channels, 10,000 conversations), and Scale (custom pricing). All plans include a 14-day free trial, no credit card required.",
  },
  {
    title: "Supported channels",
    keywords: "channel, instagram, whatsapp, messenger, telegram, sms",
    body: "FlowMind connects to Instagram DMs, WhatsApp, Facebook Messenger, Telegram, SMS, and a website live-chat widget. One agent persona serves every channel.",
  },
  {
    title: "Hours & support",
    keywords: "hours, support, help, contact, human",
    body: "Our team is available Monday–Friday, 9am–6pm ET. The AI agent answers 24/7 and hands off to a human during business hours when needed.",
  },
  {
    title: "How it differs from ManyChat",
    keywords: "manychat, difference, flow, ai, agent",
    body: "Unlike keyword flow-builders, FlowMind uses an LLM agent that holds real conversations, answers from your knowledge base, and takes actions (capturing leads, tagging, booking meetings, escalating) on its own — no flow charts to maintain.",
  },
];

for (const a of articles) addKb(a.title, a.body, a.keywords);
console.log(`Seeded knowledge base. Total articles: ${listKb().length}`);
