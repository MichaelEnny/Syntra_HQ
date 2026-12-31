import { createSupabasePglite, type SupabasePglite } from "@repo/db/supabase-pglite";
import type { GetConversationResponse } from "@repo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { pgliteOwnerClient } from "../../../../lib/conversations/pglite-owner";

const state = vi.hoisted(() => ({ userId: null as string | null, db: null as unknown }));
vi.mock("../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../lib/supabase/owner", () => ({
  createOwnerClient: () => pgliteOwnerClient(state.db as SupabasePglite, state.userId),
}));
vi.mock("../../../../lib/supabase/service", () => ({
  createServiceClient: () => {
    throw new Error("owner reads never use the service client");
  },
}));

const { GET } = await import("./route");

const OWNER = "user_a";
const OTHER = "user_b";
const PROJECT = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT = "00000000-0000-4000-8000-000000000002";
const CONVERSATION = "00000000-0000-4000-8000-0000000000c1";
const THEIR_CONVERSATION = "00000000-0000-4000-8000-0000000000c2";
const MISSING = "00000000-0000-4000-8000-0000000000ff";

let db: SupabasePglite;
beforeAll(async () => {
  db = await createSupabasePglite();
  state.db = db;
}, 60_000);
afterAll(() => db?.close());

beforeEach(async () => {
  state.userId = OWNER;
  await db.admin.exec(`
    truncate public.accounts cascade;
    insert into accounts (clerk_user_id, plan) values ('${OWNER}', 'free'), ('${OTHER}', 'pro');
    insert into projects (id, owner_id, name, public_key) values
      ('${PROJECT}', '${OWNER}', 'Mine', 'pk_mine'),
      ('${OTHER_PROJECT}', '${OTHER}', 'Theirs', 'pk_theirs');
    insert into conversations (id, project_id, visitor_id, created_at) values
      ('${CONVERSATION}', '${PROJECT}', gen_random_uuid(), '2026-12-01 10:00:00+00'),
      ('${THEIR_CONVERSATION}', '${OTHER_PROJECT}', gen_random_uuid(), '2026-12-01 10:00:00+00');
  `);
});

const get = (id: string) =>
  GET(new Request(`https://app.example/api/conversations/${id}`), { params: Promise.resolve({ id }) });

async function addMessage(conversation: string, role: "visitor" | "bot", body: string, at: string) {
  await db.admin.query("insert into messages (conversation_id, role, body, created_at) values ($1, $2, $3, $4)", [
    conversation,
    role,
    body,
    at,
  ]);
}

describe("GET /api/conversations/:id", () => {
  test("401 when signed out", async () => {
    state.userId = null;
    expect((await get(CONVERSATION)).status).toBe(401);
  });

  test("404 for another owner's conversation, and for a missing one", async () => {
    await addMessage(THEIR_CONVERSATION, "visitor", "private", "2026-12-01 10:00:01+00");
    for (const id of [THEIR_CONVERSATION, MISSING]) {
      const res = await get(id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: { code: "not_found", message: expect.any(String) } });
    }
  });

  test("400 for a bad id", async () => {
    expect((await get("nope")).status).toBe(400);
  });

  test("oldest first, visitor before bot at equal times, bodies as stored", async () => {
    // Inserted out of order; two turns share a timestamp (as save_chat_turn can).
    await addMessage(CONVERSATION, "bot", "Closed on Sundays.", "2026-12-01 10:05:00+00");
    await addMessage(CONVERSATION, "visitor", "And Sundays?", "2026-12-01 10:05:00+00");
    await addMessage(CONVERSATION, "bot", "<b>8am</b>", "2026-12-01 10:01:00+00");
    await addMessage(CONVERSATION, "visitor", "When do you open?", "2026-12-01 10:01:00+00");

    const res = await get(CONVERSATION);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as GetConversationResponse;
    expect(body.conversation).toEqual({
      id: CONVERSATION,
      projectId: PROJECT,
      visitorId: expect.any(String),
      createdAt: "2026-12-01T10:00:00+00:00",
    });
    expect(body.messages.map((m) => [m.role, m.body])).toEqual([
      ["visitor", "When do you open?"],
      ["bot", "<b>8am</b>"],
      ["visitor", "And Sundays?"],
      ["bot", "Closed on Sundays."],
    ]);
    expect(body.messages[0]).toEqual({
      id: expect.any(String),
      conversationId: CONVERSATION,
      role: "visitor",
      body: "When do you open?",
      createdAt: "2026-12-01T10:01:00+00:00",
    });
  });

  test("visitor before bot at equal times, every time (20 same-time turns)", async () => {
    for (let i = 0; i < 20; i++) {
      const at = `2026-12-01 11:${String(i).padStart(2, "0")}:00+00`;
      await addMessage(CONVERSATION, "bot", `a${i}`, at);
      await addMessage(CONVERSATION, "visitor", `q${i}`, at);
    }
    const { messages } = (await (await get(CONVERSATION)).json()) as GetConversationResponse;
    expect(messages.map((m) => m.body)).toEqual(Array.from({ length: 20 }, (_, i) => [`q${i}`, `a${i}`]).flat());
  });

  test("a conversation with no messages", async () => {
    expect(((await (await get(CONVERSATION)).json()) as GetConversationResponse).messages).toEqual([]);
  });
});
