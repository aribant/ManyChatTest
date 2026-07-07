import Anthropic from "@anthropic-ai/sdk";
import * as repo from "../db/repo.js";

/**
 * The action surface FlowMind gives the agent. This is what makes it agentic
 * rather than a flow-chart: the model decides which of these to call, with what
 * arguments, based on the live conversation — instead of an operator wiring
 * "if message contains X then do Y" by hand.
 */
export const toolDefinitions: Anthropic.Tool[] = [
  {
    name: "search_knowledge_base",
    description:
      "Search the business's knowledge base for facts, policies, product details, pricing, or hours. Call this before answering any factual question so you never guess. Returns the most relevant articles.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "What to look up, in natural language." },
      },
      required: ["query"],
    },
  },
  {
    name: "capture_lead",
    description:
      "Save contact details for this person as you learn them. Call whenever the visitor shares their name, email, or phone. Only pass fields you actually learned.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" },
        email: { type: "string" },
        phone: { type: "string" },
      },
    },
  },
  {
    name: "set_attribute",
    description:
      "Record a structured fact about the visitor (e.g. company_size, use_case, budget, interested_product). Use snake_case keys. This builds a CRM profile automatically.",
    input_schema: {
      type: "object",
      properties: {
        key: { type: "string", description: "snake_case attribute name" },
        value: { type: "string" },
      },
      required: ["key", "value"],
    },
  },
  {
    name: "add_tag",
    description:
      "Tag the contact for segmentation (e.g. 'hot-lead', 'pricing-question', 'support', 'newsletter'). Tags drive later broadcasts and routing.",
    input_schema: {
      type: "object",
      properties: { tag: { type: "string" } },
      required: ["tag"],
    },
  },
  {
    name: "schedule_meeting",
    description:
      "Book a meeting when the visitor shows real buying intent and agrees to talk to the team. Confirm a specific time with them first.",
    input_schema: {
      type: "object",
      properties: {
        starts_at: {
          type: "string",
          description: "ISO 8601 datetime the visitor agreed to, e.g. 2026-07-10T15:00:00Z",
        },
        topic: { type: "string" },
      },
      required: ["starts_at", "topic"],
    },
  },
  {
    name: "escalate_to_human",
    description:
      "Hand the conversation to a human agent. Call this when the person is upset, explicitly asks for a human, or asks something the knowledge base cannot answer and that matters. After calling, tell the visitor a human will follow up.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short reason for the handoff." },
      },
      required: ["reason"],
    },
  },
];

export interface ToolContext {
  contactId: string;
  /** Collects side-effect notes surfaced to the dashboard/live agent. */
  events: string[];
}

/** Execute a tool call and return a short natural-language result for the model. */
export function runTool(
  name: string,
  input: Record<string, any>,
  ctx: ToolContext,
): string {
  switch (name) {
    case "search_knowledge_base": {
      const hits = repo.searchKb(String(input.query ?? ""));
      if (hits.length === 0) {
        return "No matching articles found. Do not invent an answer — offer to check with the team.";
      }
      return hits
        .map((a) => `# ${a.title}\n${a.body}`)
        .join("\n\n---\n\n");
    }
    case "capture_lead": {
      const fields: Record<string, string> = {};
      for (const k of ["name", "email", "phone"] as const) {
        if (input[k]) fields[k] = String(input[k]);
      }
      if (Object.keys(fields).length === 0) return "Nothing to save.";
      repo.updateContactFields(ctx.contactId, fields);
      ctx.events.push(`Captured lead: ${Object.keys(fields).join(", ")}`);
      return `Saved: ${Object.keys(fields).join(", ")}.`;
    }
    case "set_attribute": {
      const key = String(input.key ?? "").trim();
      if (!key) return "Missing key.";
      repo.mergeAttributes(ctx.contactId, { [key]: String(input.value ?? "") });
      ctx.events.push(`Set ${key} = ${input.value}`);
      return `Recorded ${key}.`;
    }
    case "add_tag": {
      const tag = String(input.tag ?? "").trim();
      if (!tag) return "Missing tag.";
      repo.addTag(ctx.contactId, tag);
      ctx.events.push(`Tagged: ${tag}`);
      return `Tagged "${tag}".`;
    }
    case "schedule_meeting": {
      const startsAt = String(input.starts_at ?? "");
      const topic = String(input.topic ?? "Intro call");
      if (!startsAt) return "Missing start time.";
      repo.bookMeeting(ctx.contactId, startsAt, topic);
      repo.addTag(ctx.contactId, "meeting-booked");
      ctx.events.push(`Meeting booked: ${startsAt} — ${topic}`);
      return `Meeting booked for ${startsAt}.`;
    }
    case "escalate_to_human": {
      repo.updateContactFields(ctx.contactId, { status: "human_handoff" });
      repo.addTag(ctx.contactId, "needs-human");
      ctx.events.push(`Escalated to human: ${input.reason}`);
      return "Conversation flagged for a human agent. Let the visitor know a person will follow up shortly.";
    }
    default:
      return `Unknown tool: ${name}`;
  }
}
