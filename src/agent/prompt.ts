import * as repo from "../db/repo.js";

/** Build the system prompt from the configurable bot persona + live contact context. */
export function buildSystemPrompt(contactId: string): string {
  const s = repo.getBotSettings();
  const snap = repo.contactSnapshot(contactId);

  return `${s.persona}

## Your goals
${s.goals}

## Hard rules (guardrails)
${s.guardrails}

## How you operate
- You are talking to one person over a messaging channel (${snap.channel}). Keep replies short, natural, and conversational — this is chat, not email. Usually 1–3 sentences.
- You have tools. Use them proactively: look things up before answering facts, and quietly save what you learn about the person as you go. The visitor never sees your tool calls.
- Never claim a fact, price, policy, or availability you have not confirmed via search_knowledge_base. If it's not there, say you'll check and, if it matters, escalate to a human.
- One question at a time. Do not interrogate.

## What you currently know about this contact
${JSON.stringify(snap, null, 2)}

Write only the message you want to send to the visitor. Do not narrate your reasoning to them.`;
}
