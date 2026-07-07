import type { ChannelAdapter } from "./types.js";
import { telegramAdapter } from "./telegram.js";

const adapters = new Map<string, ChannelAdapter>();

export function registerAdapter(a: ChannelAdapter): void {
  adapters.set(a.name, a);
}

export function getAdapter(name: string): ChannelAdapter | undefined {
  return adapters.get(name);
}

registerAdapter(telegramAdapter);
