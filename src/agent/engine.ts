import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import * as repo from "../db/repo.js";
import { buildSystemPrompt } from "./prompt.js";
import { toolDefinitions, runTool, type ToolContext } from "./tools.js";

const client = new Anthropic({ apiKey: config.anthropicApiKey || undefined });

const MAX_TOOL_ITERATIONS = 6;

export interface AgentResult {
  reply: string;
  events: string[];
}

/**
 * Run one agent turn for a conversation. The latest user message must already be
 * persisted. Returns the assistant reply plus a list of side-effect notes.
 *
 * Prior turns are replayed as plain text; the effects of earlier tool calls are
 * already reflected in the contact snapshot injected into the system prompt, so
 * we don't need to replay historical tool_use/tool_result blocks.
 */
export async function runAgentTurn(
  conversationId: string,
  contactId: string,
): Promise<AgentResult> {
  const history = repo.getMessages(conversationId);
  const messages: Anthropic.MessageParam[] = history
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  // The Messages API requires the first message to be from the user.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (messages.length === 0) {
    messages.push({ role: "user", content: "(the visitor started a conversation)" });
  }

  const ctx: ToolContext = { contactId, events: [] };
  const system = buildSystemPrompt(contactId);

  for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
    // `thinking: adaptive` and `output_config.effort` are current API fields that
    // this SDK version doesn't type yet; they serialize to the wire unchanged.
    const params = {
      model: config.agentModel,
      max_tokens: 1024,
      system,
      thinking: { type: "adaptive" },
      output_config: { effort: config.agentEffort },
      tools: toolDefinitions,
      messages,
    } as unknown as Anthropic.MessageCreateParamsNonStreaming;
    const response = (await client.messages.create(params)) as Anthropic.Message;

    if (response.stop_reason === "tool_use") {
      messages.push({ role: "assistant", content: response.content });
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type === "tool_use") {
          const result = runTool(block.name, block.input as Record<string, any>, ctx);
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: result,
          });
        }
      }
      messages.push({ role: "user", content: toolResults });
      continue;
    }

    // Final turn — extract text.
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return { reply: text || "(no reply)", events: ctx.events };
  }

  return {
    reply: "Sorry — I got a bit tangled up there. Let me get a human to help you.",
    events: [...ctx.events, "Hit tool-iteration limit; consider human handoff."],
  };
}
