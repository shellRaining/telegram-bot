import { createOpencodeClient } from "@opencode-ai/sdk/v2";

const opencodeServerUrl =
  process.env.OPENCODE_SERVER_URL ?? "http://localhost:4096";

export const client = createOpencodeClient({ baseUrl: opencodeServerUrl });

// userId -> sessionId
const userSessions = new Map<string, string>();

async function getOrCreateSession(userId: string): Promise<string> {
  const existing = userSessions.get(userId);
  if (existing) return existing;

  const result = await client.session.create({
    title: `telegram-user-${userId}`,
  });

  if (result.error) {
    throw new Error(
      `Failed to create session: ${JSON.stringify(result.error)}`
    );
  }

  const sessionId = result.data.id;
  userSessions.set(userId, sessionId);
  console.log(`[OpenCode] Created session ${sessionId} for user ${userId}`);
  return sessionId;
}

/**
 * Send a message to the agent and return a streaming async iterable of text chunks.
 * Falls back to creating a new session if the current one has expired.
 */
export async function streamFromAgent(
  userId: string,
  text: string
): Promise<AsyncIterable<string>> {
  let sessionId = await getOrCreateSession(userId);

  // Subscribe to SSE event stream before sending the prompt,
  // so we don't miss events that arrive immediately after the request.
  const { stream } = await client.event.subscribe();

  // Send message asynchronously — returns immediately without waiting for completion.
  let promptResult = await client.session.promptAsync({
    sessionID: sessionId,
    parts: [{ type: "text", text }],
  });

  if (promptResult.error) {
    // Session may have expired — clear cache, create a new one and retry once.
    userSessions.delete(userId);
    sessionId = await getOrCreateSession(userId);

    promptResult = await client.session.promptAsync({
      sessionID: sessionId,
      parts: [{ type: "text", text }],
    });

    if (promptResult.error) {
      throw new Error(`Agent error: ${JSON.stringify(promptResult.error)}`);
    }
  }

  const targetSessionId = sessionId;

  async function* generateChunks(): AsyncGenerator<string> {
    for await (const event of stream) {
      if (event.type === "message.part.delta") {
        const { sessionID, field, delta } = event.properties;
        if (sessionID === targetSessionId && field === "text") {
          yield delta;
        }
      } else if (event.type === "session.idle") {
        if (event.properties.sessionID === targetSessionId) {
          break;
        }
      }
    }
  }

  return generateChunks();
}
