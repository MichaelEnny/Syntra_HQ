import { CONVERSATIONS_PAGE_SIZE } from "@repo/shared";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { decodeCursor, encodeCursor, getConversation, listConversations } from "./conversations";

const ID = "33333333-3333-4333-8333-333333333333";

describe("cursor", () => {
  test("round-trips created_at (microseconds kept) and id", () => {
    const cursor = { createdAt: "2026-12-31T22:00:00.123456+00:00", id: ID };
    const encoded = encodeCursor(cursor);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(encoded)).toEqual(cursor);
    expect(decodeCursor(encodeCursor({ createdAt: "2026-12-31T22:00:00Z", id: ID }))).not.toBeNull();
  });

  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  test.each([
    ["not base64url", "abc$%"],
    ["no separator", b64("2026-12-31T22:00:00Z")],
    ["a bad id", b64("2026-12-31T22:00:00Z|nope")],
    ["a bad time", b64(`yesterday|${ID}`)],
    ["an impossible date", b64(`2026-13-45T22:00:00Z|${ID}`)],
    ["SQL in it", b64(`2026-12-31T22:00:00Z'; drop table x; --|${ID}`)],
    ["an extra part", b64(`2026-12-31T22:00:00Z|${ID}|x`)],
    ["empty", ""],
  ])("rejects %s", (_name, value) => {
    expect(decodeCursor(value)).toBeNull();
  });
});

/** supabase-js with a recording fetch: checks the requests the helpers make. */
function recordingClient(responses: unknown[]) {
  const calls: { method: string; url: URL; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url: new URL(String(input)), body: init?.body ? JSON.parse(String(init.body)) : null });
      return Response.json(responses.shift() ?? [], { status: 200 });
    }),
  );
  return { client: createClient("https://dev.supabase.co", "sb_publishable_test", { accessToken: async () => "token" }), calls };
}
afterEach(() => vi.unstubAllGlobals());

describe("the requests supabase-js sends", () => {
  test("list: POST rpc/list_conversations with the cursor and one row more than a page", async () => {
    const { client, calls } = recordingClient([[]]);
    await listConversations(client, "p1", { createdAt: "2026-12-31T22:00:00.5+00:00", id: ID });
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url.pathname).toBe("/rest/v1/rpc/list_conversations");
    expect(calls[0]!.body).toEqual({
      p_project_id: "p1",
      p_before_created_at: "2026-12-31T22:00:00.5+00:00",
      p_before_id: ID,
      p_limit: CONVERSATIONS_PAGE_SIZE + 1,
    });
  });

  test("first page: no cursor arguments", async () => {
    const { client, calls } = recordingClient([[]]);
    await listConversations(client, "p1", null);
    expect(calls[0]!.body).toEqual({ p_project_id: "p1", p_limit: CONVERSATIONS_PAGE_SIZE + 1 });
  });

  test("thread: the conversation by id, then its messages by created_at, role desc, id", async () => {
    const { client, calls } = recordingClient([
      [{ id: ID, project_id: "p1", visitor_id: "v1", created_at: "2026-12-31T22:00:00+00:00" }],
      [],
    ]);
    await getConversation(client, ID);
    expect(calls[0]!.url.pathname).toBe("/rest/v1/conversations");
    expect(calls[0]!.url.searchParams.get("id")).toBe(`eq.${ID}`);
    expect(calls[1]!.url.pathname).toBe("/rest/v1/messages");
    expect(calls[1]!.url.searchParams.get("conversation_id")).toBe(`eq.${ID}`);
    expect(calls[1]!.url.searchParams.get("order")).toBe("created_at.asc,role.desc,id.asc");
  });
});
