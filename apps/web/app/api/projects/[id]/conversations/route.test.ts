import { createSupabasePglite, type SupabasePglite } from "@repo/db/supabase-pglite";
import { CONVERSATIONS_PAGE_SIZE, type ListConversationsResponse } from "@repo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { pgliteOwnerClient } from "../../../../../lib/conversations/pglite-owner";

const state = vi.hoisted(() => ({ userId: null as string | null, db: null as unknown }));
vi.mock("../../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../../lib/supabase/owner", () => ({
  createOwnerClient: () => pgliteOwnerClient(state.db as SupabasePglite, state.userId),
}));
vi.mock("../../../../../lib/supabase/service", () => ({
  createServiceClient: () => {
    throw new Error("owner reads never use the service client");
  },
}));

const { GET } = await import("./route");

const OWNER = "user_a";
const OTHER = "user_b";
const PROJECT = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT = "00000000-0000-4000-8000-000000000002";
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
  `);
});

/** `n` conversations in the project, on only 4 distinct created_at values, each with a question and a reply. */
async function seed(n: number, project = PROJECT) {
  await db.admin.query(
    `with c as (
       insert into conversations (project_id, visitor_id, created_at)
       select $1, gen_random_uuid(), timestamptz '2026-12-01 10:00:00.123456+00' + make_interval(days => g % 4)
       from generate_series(1, $2) g
       returning id, created_at
     )
     insert into messages (conversation_id, role, body, created_at)
     select id, r.role, r.role || ' says hi', created_at
     from c, (values ('visitor'), ('bot')) r(role)`,
    [project, n],
  );
}

const get = (project: string, cursor?: string) =>
  GET(new Request(`https://app.example/api/projects/${project}/conversations${cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`}`), {
    params: Promise.resolve({ id: project }),
  });

/** Every row, newest first, as the database orders them. */
async function expectedIds(project = PROJECT) {
  const { rows } = await db.admin.query<{ id: string }>(
    "select id from conversations where project_id = $1 order by created_at desc, id desc",
    [project],
  );
  return rows.map((r) => r.id);
}

describe("GET /api/projects/:id/conversations", () => {
  test("401 when signed out", async () => {
    state.userId = null;
    const res = await get(PROJECT);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });

  test("404 for another owner's project, and for a missing one", async () => {
    await seed(3, OTHER_PROJECT);
    for (const project of [OTHER_PROJECT, MISSING]) {
      const res = await get(project);
      expect(res.status).toBe(404);
      expect((await res.json()).error.code).toBe("not_found");
    }
  });

  test("400 for a bad project id", async () => {
    expect((await get("not-a-uuid")).status).toBe(400);
  });

  test.each([
    ["garbage", "%%%"],
    ["base64 of junk", Buffer.from("hello").toString("base64url")],
    ["a bad id", Buffer.from("2026-12-01T10:00:00+00:00|x").toString("base64url")],
    ["too long", "a".repeat(201)],
    ["empty", ""],
  ])("400 for a malformed cursor (%s)", async (_name, cursor) => {
    const res = await get(PROJECT, cursor);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_input");
  });

  test("an empty project: no conversations and nextCursor null", async () => {
    expect(await (await get(PROJECT)).json()).toEqual({ conversations: [], nextCursor: null });
  });

  test("two pages over equal created_at values: no gap, no repeat, the last page's nextCursor is null", async () => {
    const total = CONVERSATIONS_PAGE_SIZE + 25;
    await seed(total);
    await seed(5, OTHER_PROJECT);

    const first = (await (await get(PROJECT)).json()) as ListConversationsResponse;
    expect(first.conversations).toHaveLength(CONVERSATIONS_PAGE_SIZE);
    expect(first.nextCursor).toEqual(expect.any(String));

    const second = (await (await get(PROJECT, first.nextCursor!)).json()) as ListConversationsResponse;
    expect(second.conversations).toHaveLength(25);
    expect(second.nextCursor).toBeNull();

    const ids = [...first.conversations, ...second.conversations].map((c) => c.id);
    expect(ids).toEqual(await expectedIds());
    expect(new Set(ids).size).toBe(total);
  });

  test("exactly one full page: nextCursor null", async () => {
    await seed(CONVERSATIONS_PAGE_SIZE);
    const page = (await (await get(PROJECT)).json()) as ListConversationsResponse;
    expect(page.conversations).toHaveLength(CONVERSATIONS_PAGE_SIZE);
    expect(page.nextCursor).toBeNull();
  });

  test("each summary has the shared shape: preview, count, and the stored time", async () => {
    await seed(1);
    const { conversations } = (await (await get(PROJECT)).json()) as ListConversationsResponse;
    expect(conversations[0]).toEqual({
      id: expect.any(String),
      projectId: PROJECT,
      visitorId: expect.any(String),
      createdAt: expect.stringMatching(/^2026-12-0\dT10:00:00\.123456\+00:00$/),
      firstMessagePreview: "visitor says hi",
      messageCount: 2,
    });
  });

  test("responses are not cached", async () => {
    expect((await get(PROJECT)).headers.get("Cache-Control")).toBe("no-store");
  });
});
