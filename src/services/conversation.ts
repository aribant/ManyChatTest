import * as repo from "../db/repo.js";
import { runAgentTurn } from "../agent/engine.js";
import type { InboundMessage } from "../channels/types.js";

export interface HandledMessage {
  reply: string;
  events: string[];
  contactId: string;
  conversationId: string;
  handledByHuman: boolean;
}

/**
 * The core pipeline: take a normalized inbound message from any channel, run it
 * through the agent, persist everything, and return the reply to be delivered.
 *
 * If the contact is in human_handoff, the bot stays silent (the human owns the
 * thread) but the message is still recorded.
 */
export async function handleInbound(msg: InboundMessage): Promise<HandledMessage> {
  const contact = repo.upsertContact(msg.channel, msg.channelUserId, msg.name);
  if (msg.name && !contact.name) repo.updateContactFields(contact.id, { name: msg.name });

  const conversation = repo.getOrCreateConversation(contact.id, msg.channel);
  repo.addMessage(conversation.id, "user", msg.text);

  if (contact.status === "human_handoff") {
    return {
      reply: "",
      events: [],
      contactId: contact.id,
      conversationId: conversation.id,
      handledByHuman: true,
    };
  }

  const { reply, events } = await runAgentTurn(conversation.id, contact.id);
  repo.addMessage(conversation.id, "assistant", reply, { events });

  return {
    reply,
    events,
    contactId: contact.id,
    conversationId: conversation.id,
    handledByHuman: false,
  };
}

/** A human agent sending a message into a conversation from the dashboard. */
export async function sendHumanReply(conversationId: string, text: string): Promise<void> {
  repo.addMessage(conversationId, "assistant", text, { by: "human" });
}
