import { Chat } from "chat";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import { createMemoryState } from "@chat-adapter/state-memory";
import { streamFromAgent, StreamChunk } from "./agent.js";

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

async function postWithSplit(thread: any, chunks: AsyncIterable<StreamChunk>) {
  let buffer = "";
  const MAX_LENGTH = 4096;

  for await (const chunk of chunks) {
    if (chunk.type === "split") {
      if (buffer.trim()) {
        await thread.post(buffer.trim());
        buffer = "";
      }
      continue;
    }

    buffer += chunk.content;

    if (buffer.length >= MAX_LENGTH) {
      const splitPoint = buffer.lastIndexOf("\n", MAX_LENGTH);
      if (splitPoint > MAX_LENGTH / 2) {
        await thread.post(buffer.slice(0, splitPoint).trim());
        buffer = buffer.slice(splitPoint);
      } else {
        await thread.post(buffer.slice(0, MAX_LENGTH).trim());
        buffer = buffer.slice(MAX_LENGTH);
      }
    }
  }

  if (buffer.trim()) {
    await thread.post(buffer.trim());
  }
}

bot.onNewMessage(/.*/, async (thread, message) => {
  const userId = message.author.userId;
  console.log(`[Message] ${message.author.userName}: ${message.text}`);
  try {
    const chunks = await streamFromAgent(userId, message.text ?? "");
    await postWithSplit(thread, chunks);
  } catch (e) {
    console.error("[Message] Agent error:", e);
    await thread.post("发生错误，请重试");
  }
});

bot.onNewMention(async (thread, message) => {
  const userId = message.author.userId;
  console.log(`[Mention] ${message.author.userName}: ${message.text}`);
  try {
    await thread.subscribe();
    const chunks = await streamFromAgent(userId, message.text ?? "");
    await postWithSplit(thread, chunks);
  } catch (e) {
    console.error("[Mention] Error:", e);
    await thread.post("发生错误，请重试");
  }
});

bot.onSubscribedMessage(async (thread, message) => {
  if (!(thread.adapter.name === "telegram" || message.isMention)) {
    return;
  }
  const userId = message.author.userId;
  console.log(`[Subscribed] ${message.author.userName}: ${message.text}`);
  try {
    const chunks = await streamFromAgent(userId, message.text ?? "");
    await postWithSplit(thread, chunks);
  } catch (e) {
    console.error("[Subscribed] Agent error:", e);
    await thread.post("发生错误，请重试");
  }
});
