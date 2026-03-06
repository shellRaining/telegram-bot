import {
  createOpencodeClient,
  Event,
  EventMessagePartDelta,
  EventMessagePartUpdated,
} from "@opencode-ai/sdk/v2";

const opencodeServerUrl =
  process.env.OPENCODE_SERVER_URL ?? "http://localhost:4096";

export const client = createOpencodeClient({ baseUrl: opencodeServerUrl });

const userSessions = new Map<string, string>();

async function getOrCreateSession(userId: string): Promise<string> {
  const existing = userSessions.get(userId);
  if (existing) return existing;

  const result = await client.session.create({
    title: `telegram-user-${userId}`,
  });

  if (result.error) {
    throw new Error(
      `Failed to create session: ${JSON.stringify(result.error)}`,
    );
  }

  const sessionId = result.data.id;
  userSessions.set(userId, sessionId);
  console.log(`[OpenCode] Created session ${sessionId} for user ${userId}`);
  return sessionId;
}

export interface StreamChunk {
  type: "text" | "split";
  content: string;
}

interface StreamContext {
  partTypes: Map<string, string>;
  toolStates: Map<string, string>;
}

function handlePartUpdated(
  context: StreamContext,
  event: EventMessagePartUpdated,
): StreamChunk | null {
  const { part } = event.properties;
  const { partTypes, toolStates } = context;

  partTypes.set(part.id, part.type);

  if (part.type === "tool") {
    const prevStatus = toolStates.get(part.id);
    const newStatus = part.state?.status;

    toolStates.set(part.id, newStatus);

    if (prevStatus !== "running" && newStatus === "running") {
      return { type: "split", content: "" };
    }
  }

  return null;
}

function handlePartDelta(
  context: StreamContext,
  event: EventMessagePartDelta,
): StreamChunk | null {
  const { partID, delta } = event.properties;
  const partType = context.partTypes.get(partID);

  if (partType === "reasoning") return null;

  if (partType === "text") {
    return { type: "text", content: delta };
  }

  return null;
}

async function* processStream(
  stream: AsyncIterable<Event>,
): AsyncGenerator<StreamChunk> {
  const context: StreamContext = {
    partTypes: new Map<string, string>(),
    toolStates: new Map<string, string>(),
  };

  for await (const event of stream) {
    if (event.type === "message.part.updated") {
      console.log("message.part.updated");
      const chunk = handlePartUpdated(context, event);
      if (chunk) yield chunk;
    } else if (event.type === "message.part.delta") {
      console.log("message.part.delta");
      const chunk = handlePartDelta(context, event);
      if (chunk) yield chunk;
    } else if (event.type === "session.idle") {
      break;
    }
  }
}

export async function streamFromAgent(
  userId: string,
  text: string,
): Promise<AsyncIterable<StreamChunk>> {
  let sessionId = await getOrCreateSession(userId);
  const { stream } = await client.event.subscribe();

  let promptResult = await client.session.promptAsync({
    sessionID: sessionId,
    parts: [{ type: "text", text }],
  });

  if (promptResult.error) {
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

  return processStream(stream);
}
