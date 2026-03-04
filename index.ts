import { Hono } from "hono";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import { createMemoryState } from "@chat-adapter/state-memory";
import { Chat } from "chat";
import { createOpencodeClient } from "@opencode-ai/sdk";

const app = new Hono();
const port = process.env.PORT ? parseInt(process.env.PORT) : 3457;

const opencodeServerUrl =
  process.env.OPENCODE_SERVER_URL ?? "http://localhost:4096";

const client = createOpencodeClient({ baseUrl: opencodeServerUrl });

// userId -> sessionId
const userSessions = new Map<string, string>();

async function getOrCreateSession(userId: string): Promise<string> {
  const existing = userSessions.get(userId);
  if (existing) return existing;

  const result = await client.session.create({
    body: { title: `telegram-user-${userId}` },
  });

  if (result.error) {
    throw new Error(`Failed to create session: ${JSON.stringify(result.error)}`);
  }

  const sessionId = result.data.id;
  userSessions.set(userId, sessionId);
  console.log(`[OpenCode] Created session ${sessionId} for user ${userId}`);
  return sessionId;
}

async function sendToAgent(userId: string, text: string): Promise<string> {
  const sessionId = await getOrCreateSession(userId);

  const result = await client.session.prompt({
    path: { id: sessionId },
    body: {
      parts: [{ type: "text", text }],
    },
  });

  if (result.error) {
    // session 可能已过期，清除缓存后重试一次
    userSessions.delete(userId);
    const freshSessionId = await getOrCreateSession(userId);
    const retry = await client.session.prompt({
      path: { id: freshSessionId },
      body: {
        parts: [{ type: "text", text }],
      },
    });
    if (retry.error) {
      throw new Error(`Agent error: ${JSON.stringify(retry.error)}`);
    }
    return extractText(retry.data.parts);
  }

  return extractText(result.data.parts);
}

function extractText(parts: Array<{ type: string; text?: string }>): string {
  const texts = parts
    .filter((p) => p.type === "text" && p.text)
    .map((p) => p.text as string);
  return texts.join("").trim() || "(no response)";
}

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
  const userId = message.author.userId;
  console.log(`[Message] ${message.author.userName}: ${message.text}`);
  try {
    const reply = await sendToAgent(userId, message.text ?? "");
    await thread.post(reply);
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
    const reply = await sendToAgent(userId, message.text ?? "");
    await thread.post(reply);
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
    const reply = await sendToAgent(userId, message.text ?? "");
    await thread.post(reply);
  } catch (e) {
    console.error("[Subscribed] Agent error:", e);
    await thread.post("Sorry, I encountered an error. Please try again.");
  }
});

app.post("/webhook/telegram", async (c) => {
  return bot.webhooks.telegram(c.req.raw);
});

app.get("/", (c) => c.text("Telegram Bot is running!"));
app.get("/health", (c) => c.json({ status: "ok" }));

console.log(`Server starting on port ${port}`);
console.log(`OpenCode server: ${opencodeServerUrl}`);
export default {
  port,
  fetch: app.fetch,
};
