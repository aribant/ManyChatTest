/** A normalized inbound message, regardless of which platform it came from. */
export interface InboundMessage {
  channel: string;
  channelUserId: string;
  name?: string;
  text: string;
}

/** A channel that can push a reply back to the user out-of-band (e.g. Telegram). */
export interface ChannelAdapter {
  name: string;
  /** Send a message to a user on this channel. */
  send(channelUserId: string, text: string): Promise<void>;
}
