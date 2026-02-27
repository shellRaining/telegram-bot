import { Hono } from "hono";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import { createMemoryState } from "@chat-adapter/state-memory";
import { Chat } from "chat";

const app = new Hono();
const port = process.env.PORT ? parseInt(process.env.PORT) : 3457;

const bot = new Chat({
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
  console.log(`[Message] ${message.author.userName}: ${message.text}`);
  await thread.post(`You said: ${message.text}`);
});

bot.onNewMention(async (thread, message) => {
  console.log(`[Mention] ${message.author.userName}: ${message.text}`);
  try {
    await thread.subscribe();
    console.log("[Mention] Subscribed to thread");
    await thread.post("Hello! Thanks for mentioning me!");
    console.log("[Mention] Reply sent!");
  } catch (e) {
    console.error("[Mention] Error:", e);
  }
});

bot.onSubscribedMessage(async (thread, message) => {
  if (!(thread.adapter.name === "telegram" || message.isMention)) {
    return;
  }
  console.log(`[Subscribed] ${message.author.userName}: ${message.text}`);
  await thread.post(`You said: ${message.text}`);
});

app.post("/webhook/telegram", async (c) => {
  return bot.webhooks.telegram(c.req.raw);
});

app.get("/", (c) => c.text("Telegram Bot is running!"));
app.get("/health", (c) => c.json({ status: "ok" }));

console.log(`Server starting on port ${port}`);
export default {
  port,
  fetch: app.fetch,
};
