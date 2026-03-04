import { Chat } from "chat";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import { createMemoryState } from "@chat-adapter/state-memory";
import { streamFromAgent } from "./agent.js";

export const bot = new Chat({
  userName: "shellRainingClaw_bot",
  adapters: {
    telegram: createTelegramAdapter({
      botToken: process.env.TELEGRAM_BOT_TOKEN!,
      secretToken: process.env.TELEGRAM_WEBHOOK_SECRET,
    }),
  },
  state: createMemoryState(),
  logger: "info",
});

bot.onNewMessage(/.*/, async (thread, message) => {
  const userId = message.author.userId;
  console.log(`[Message] ${message.author.userName}: ${message.text}`);
  try {
    const stream = await streamFromAgent(userId, message.text ?? "");
    await thread.post(stream);
  } catch (e) {
    console.error("[Message] Agent error:", e);
    await thread.post("Sorry, I encountered an error. Please try again.");
  }
});

bot.onNewMention(async (thread, message) => {
  const userId = message.author.userId;
  console.log(`[Mention] ${message.author.userName}: ${message.text}`);
  try {
    await thread.subscribe();
    const stream = await streamFromAgent(userId, message.text ?? "");
    await thread.post(stream);
  } catch (e) {
    console.error("[Mention] Error:", e);
    await thread.post("Sorry, I encountered an error. Please try again.");
  }
});

bot.onSubscribedMessage(async (thread, message) => {
  if (!(thread.adapter.name === "telegram" || message.isMention)) {
    return;
  }
  const userId = message.author.userId;
  console.log(`[Subscribed] ${message.author.userName}: ${message.text}`);
  try {
    const stream = await streamFromAgent(userId, message.text ?? "");
    await thread.post(stream);
  } catch (e) {
    console.error("[Subscribed] Agent error:", e);
    await thread.post("Sorry, I encountered an error. Please try again.");
  }
});
