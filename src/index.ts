import { Hono } from "hono";
import { bot } from "./bot.js";

const app = new Hono();
const port = process.env.PORT ? parseInt(process.env.PORT) : 3457;

const opencodeServerUrl =
  process.env.OPENCODE_SERVER_URL ?? "http://localhost:4096";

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
