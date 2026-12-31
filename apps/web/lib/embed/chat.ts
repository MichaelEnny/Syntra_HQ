import { EMBED_MESSAGE_SOURCE, type ApiErrorCode, type PostChatRequest, type PostChatResponse } from "@repo/shared";

/** The friendly line the panel shows for each failure. Never the server's own message. */
export const CHAT_ERROR_MESSAGES = {
  rate_limited: "You're sending messages quickly. Wait a moment.",
  quota_reached: "This chat is resting for now. Try again later.",
  message_blocked: "I can't help with that message. Try asking another way.",
  invalid_input: "Your message couldn't be sent. Keep it under 1,000 characters.",
  other: "Your message couldn't be sent. Try again.",
} as const;

export type ChatOutcome = { ok: true; reply: string } | { ok: false; error: string };

type SessionStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One conversation per widget key, per tab. */
export const conversationKey = (publicKey: string) => `${EMBED_MESSAGE_SOURCE}:conversation:${publicKey}`;

/**
 * The iframe's sessionStorage: it lasts while the tab is open, so a reload or a return
 * visit starts a new chat (product owner's choice). Null when the browser blocks it.
 */
export function sessionStore(): SessionStore | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// When sessionStorage is blocked, the conversation lasts for this page only.
const memory = new Map<string, string>();

function readConversation(storage: SessionStore | null, key: string): string | undefined {
  try {
    const id = storage ? storage.getItem(key) : memory.get(key);
    return id && UUID.test(id) ? id : undefined;
  } catch {
    return memory.get(key);
  }
}

function writeConversation(storage: SessionStore | null, key: string, id: string | undefined) {
  try {
    if (!storage) throw new Error("no storage");
    if (id) storage.setItem(key, id);
    else storage.removeItem(key);
  } catch {
    if (id) memory.set(key, id);
    else memory.delete(key);
  }
}

/** For tests only. */
export function resetMemoryConversations() {
  memory.clear();
}

const errorCodeOf = (body: unknown): ApiErrorCode | undefined =>
  (body as { error?: { code?: ApiErrorCode } } | null)?.error?.code;

function friendly(code: ApiErrorCode | undefined): string {
  switch (code) {
    case "rate_limited":
    case "quota_reached":
    case "message_blocked":
    case "invalid_input":
      return CHAT_ERROR_MESSAGES[code];
    default:
      return CHAT_ERROR_MESSAGES.other;
  }
}

/**
 * Sends a visitor's message to `POST /api/widget/chat` (same origin as the panel), with
 * this tab's conversation if there is one, and keeps the conversation the route returns.
 * Never throws: a failure comes back as a friendly line to show.
 */
export async function sendChat(input: {
  publicKey: string;
  visitorId: string;
  message: string;
  storage?: SessionStore | null;
  fetchFn?: typeof fetch;
}): Promise<ChatOutcome> {
  const storage = input.storage === undefined ? sessionStore() : input.storage;
  const fetchFn = input.fetchFn ?? fetch;
  const key = conversationKey(input.publicKey);

  const attempt = async (conversationId: string | undefined) => {
    const body: PostChatRequest = {
      key: input.publicKey,
      visitorId: input.visitorId,
      message: input.message,
      ...(conversationId ? { conversationId } : {}),
    };
    const res = await fetchFn("/api/widget/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
    });
    const json: unknown = await res.json().catch(() => null);
    return { res, json };
  };

  try {
    const stored = readConversation(storage, key);
    let { res, json } = await attempt(stored);
    // The stored conversation is gone (e.g. deleted): forget it and start a new one.
    if (res.status === 404 && stored) {
      writeConversation(storage, key, undefined);
      ({ res, json } = await attempt(undefined));
    }
    if (!res.ok) return { ok: false, error: friendly(errorCodeOf(json)) };

    const data = json as Partial<PostChatResponse> | null;
    if (typeof data?.reply !== "string" || typeof data.conversationId !== "string") {
      return { ok: false, error: CHAT_ERROR_MESSAGES.other };
    }
    writeConversation(storage, key, data.conversationId);
    return { ok: true, reply: data.reply };
  } catch {
    return { ok: false, error: CHAT_ERROR_MESSAGES.other };
  }
}
