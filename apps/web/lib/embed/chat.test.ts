import { beforeEach, describe, expect, test, vi } from "vitest";
import { CHAT_ERROR_MESSAGES, conversationKey, resetMemoryConversations, sendChat } from "./chat";

const KEY = "pk_test_bakery";
const VISITOR = "22222222-2222-4222-8222-222222222222";
const CONV_1 = "33333333-3333-4333-8333-333333333333";
const CONV_2 = "44444444-4444-4444-8444-444444444444";

/** A Storage-like map, standing in for one tab's sessionStorage. */
function tabStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

/** A fetch that answers each call with the next response and records request bodies. */
function fakeFetch(...responses: (Response | Error)[]) {
  const bodies: Record<string, unknown>[] = [];
  const inits: RequestInit[] = [];
  const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(String(url)).toBe("/api/widget/chat");
    inits.push(init ?? {});
    bodies.push(JSON.parse(String(init?.body)));
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, bodies, inits };
}

const ok = (conversationId: string, reply = "We open at 8am.") => Response.json({ conversationId, reply });
const err = (status: number, code: string) => Response.json({ error: { code, message: "server text that must not show" } }, { status });

beforeEach(() => resetMemoryConversations());

describe("sendChat", () => {
  test("first message: no conversationId; the returned one is kept in sessionStorage", async () => {
    const storage = tabStorage();
    const { fetchFn, bodies, inits } = fakeFetch(ok(CONV_1));
    expect(await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "Hours?", storage, fetchFn })).toEqual({
      ok: true,
      reply: "We open at 8am.",
    });
    expect(bodies).toEqual([{ key: KEY, visitorId: VISITOR, message: "Hours?" }]);
    expect(inits[0]).toMatchObject({ method: "POST", credentials: "omit" });
    expect(storage.map.get(conversationKey(KEY))).toBe(CONV_1);
  });

  test("the conversationId is reused within the tab", async () => {
    const storage = tabStorage();
    const { fetchFn, bodies } = fakeFetch(ok(CONV_1), ok(CONV_1), ok(CONV_1));
    for (const message of ["a", "b", "c"]) await sendChat({ publicKey: KEY, visitorId: VISITOR, message, storage, fetchFn });
    expect(bodies.map((b) => b.conversationId)).toEqual([undefined, CONV_1, CONV_1]);
  });

  test("after sessionStorage clears (a new tab, a reload into a new session), no conversationId is sent", async () => {
    const storage = tabStorage();
    const { fetchFn, bodies } = fakeFetch(ok(CONV_1), ok(CONV_2));
    await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage, fetchFn });
    storage.map.clear();
    await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "b", storage, fetchFn });
    expect(bodies[1]).not.toHaveProperty("conversationId");
    expect(storage.map.get(conversationKey(KEY))).toBe(CONV_2);
  });

  test("each widget key has its own conversation", async () => {
    const storage = tabStorage();
    const { fetchFn, bodies } = fakeFetch(ok(CONV_1), ok(CONV_2));
    await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage, fetchFn });
    await sendChat({ publicKey: "pk_other_site", visitorId: VISITOR, message: "b", storage, fetchFn });
    expect(bodies[1]).not.toHaveProperty("conversationId");
  });

  test.each([
    [429, "rate_limited", "You're sending messages quickly. Wait a moment."],
    [429, "quota_reached", "This chat is resting for now. Try again later."],
    [400, "message_blocked", CHAT_ERROR_MESSAGES.message_blocked],
    [400, "invalid_input", CHAT_ERROR_MESSAGES.invalid_input],
    [500, "internal_error", CHAT_ERROR_MESSAGES.other],
    [404, "not_found", CHAT_ERROR_MESSAGES.other],
  ])("%i %s → its friendly message, never the server's text", async (status, code, expected) => {
    const storage = tabStorage();
    const { fetchFn } = fakeFetch(err(status, code));
    const outcome = await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage, fetchFn });
    expect(outcome).toEqual({ ok: false, error: expected });
    expect(JSON.stringify(outcome)).not.toContain("server text");
    expect(storage.map.size).toBe(0);
  });

  test("a network error → the generic friendly message", async () => {
    const { fetchFn } = fakeFetch(new TypeError("Failed to fetch"));
    expect(await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage: tabStorage(), fetchFn })).toEqual({
      ok: false,
      error: CHAT_ERROR_MESSAGES.other,
    });
  });

  test.each([
    ["not JSON", () => new Response("<html>", { status: 502 })],
    ["a 200 without a reply", () => Response.json({ conversationId: CONV_1 })],
  ])("%s → the generic friendly message", async (_name, response) => {
    const { fetchFn } = fakeFetch(response());
    expect((await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage: tabStorage(), fetchFn })).ok).toBe(false);
  });

  test("a stored conversation that's gone (404): forgotten, and the message is sent once more as a new chat", async () => {
    const storage = tabStorage();
    storage.setItem(conversationKey(KEY), CONV_1);
    const { fetchFn, bodies } = fakeFetch(err(404, "not_found"), ok(CONV_2));
    expect((await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage, fetchFn })).ok).toBe(true);
    expect(bodies.map((b) => b.conversationId)).toEqual([CONV_1, undefined]);
    expect(storage.map.get(conversationKey(KEY))).toBe(CONV_2);
  });

  test("blocked sessionStorage: the conversation lasts for this page, in memory", async () => {
    const blocked = {
      getItem: () => { throw new Error("SecurityError"); },
      setItem: () => { throw new Error("SecurityError"); },
      removeItem: () => { throw new Error("SecurityError"); },
    };
    const { fetchFn, bodies } = fakeFetch(ok(CONV_1), ok(CONV_1));
    await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "a", storage: blocked, fetchFn });
    await sendChat({ publicKey: KEY, visitorId: VISITOR, message: "b", storage: blocked, fetchFn });
    expect(bodies[1]!.conversationId).toBe(CONV_1);
  });

  test("the copy the product owner chose", () => {
    expect(CHAT_ERROR_MESSAGES.rate_limited).toBe("You're sending messages quickly. Wait a moment.");
    expect(CHAT_ERROR_MESSAGES.quota_reached).toBe("This chat is resting for now. Try again later.");
  });
});
