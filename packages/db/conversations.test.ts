import { CONVERSATIONS_PAGE_SIZE } from "@repo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createSupabasePglite, type SupabasePglite } from "./supabase-pglite";

const OWNER = "user_a";
const OTHER = "user_b";
const PROJECT = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT = "00000000-0000-4000-8000-000000000002";
const DENIED = /permission denied/;

interface Row {
  id: string;
  project_id: string;
  visitor_id: string;
  created_at: string | Date;
  first_message_preview: string;
  message_count: number;
}

let db: SupabasePglite;
beforeAll(async () => {
  db = await createSupabasePglite();
}, 60_000);
afterAll(() => db?.close());

beforeEach(async () => {
  await db.admin.exec(`
    truncate public.accounts cascade;
    insert into accounts (clerk_user_id, plan) values ('${OWNER}', 'free'), ('${OTHER}', 'pro');
    insert into projects (id, owner_id, name, public_key) values
      ('${PROJECT}', '${OWNER}', 'Mine', 'pk_mine'),
      ('${OTHER_PROJECT}', '${OTHER}', 'Theirs', 'pk_theirs');
  `);
});

/** A conversation with the given messages, created at `at`. Returns its id. */
async function conversation(at: string, messages: [role: "visitor" | "bot", body: string][] = [], project = PROJECT) {
  const { rows } = await db.admin.query<{ id: string }>(
    "insert into conversations (project_id, visitor_id, created_at) values ($1, gen_random_uuid(), $2) returning id",
    [project, at],
  );
  const id = rows[0]!.id;
  let second = 0;
  for (const [role, body] of messages) {
    await db.admin.query(
      "insert into messages (conversation_id, role, body, created_at) values ($1, $2, $3, $4::timestamptz + make_interval(secs => $5))",
      [id, role, body, at, ++second],
    );
  }
  return id;
}

const list = (as: string | null, args: { before?: [string | Date, string]; limit?: number; project?: string } = {}) =>
  db
    .queryAs<Row>(
      as === null ? "anon" : "authenticated",
      as,
      "select * from list_conversations($1, $2, $3, $4)",
      [args.project ?? PROJECT, args.before?.[0] ?? null, args.before?.[1] ?? null, args.limit ?? CONVERSATIONS_PAGE_SIZE],
    )
    .then((r) => r.rows);

/** Pages through everything with the given page size. */
async function allPages(limit: number) {
  const ids: string[] = [];
  let before: [string | Date, string] | undefined;
  for (let i = 0; i < 100; i++) {
    const page = await list(OWNER, { before, limit });
    ids.push(...page.map((r) => r.id));
    if (page.length < limit) break;
    const last = page.at(-1)!;
    before = [last.created_at, last.id];
  }
  return ids;
}

describe("list_conversations", () => {
  test("newest first, with the first visitor message and the message count", async () => {
    const old = await conversation("2026-12-01T10:00:00Z", [
      ["visitor", "When do you open?"],
      ["bot", "At 8am."],
      ["visitor", "And Sundays?"],
      ["bot", "Closed."],
    ]);
    const recent = await conversation("2026-12-02T10:00:00Z", [
      ["visitor", "Do you deliver?"],
      ["bot", "Yes."],
    ]);
    const rows = await list(OWNER);
    expect(rows.map((r) => r.id)).toEqual([recent, old]);
    expect(rows.map((r) => [r.first_message_preview, r.message_count])).toEqual([
      ["Do you deliver?", 2],
      ["When do you open?", 4],
    ]);
    expect(rows[0]).toMatchObject({ project_id: PROJECT });
    expect(rows[0]!.visitor_id).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("the preview is the first visitor message even when a bot message comes first", async () => {
    await conversation("2026-12-01T10:00:00Z", [
      ["bot", "Hi! How can I help?"],
      ["visitor", "Price list?"],
    ]);
    expect((await list(OWNER))[0]!.first_message_preview).toBe("Price list?");
  });

  test("a long first message is cut to 140 characters with an ellipsis; 140 exactly is kept whole", async () => {
    await conversation("2026-12-01T10:00:00Z", [["visitor", "a".repeat(141)]]);
    await conversation("2026-12-02T10:00:00Z", [["visitor", "b".repeat(140)]]);
    const [exact, long] = await list(OWNER);
    expect(exact!.first_message_preview).toBe("b".repeat(140));
    expect(long!.first_message_preview).toBe(`${"a".repeat(139)}…`);
    expect([...long!.first_message_preview]).toHaveLength(140);
  });

  test("a conversation with no messages: an empty preview and a count of 0", async () => {
    await conversation("2026-12-01T10:00:00Z");
    expect(await list(OWNER)).toMatchObject([{ first_message_preview: "", message_count: 0 }]);
  });

  test("paging over equal created_at values has no gaps or repeats", async () => {
    const expected: string[] = [];
    // 3 timestamps, 7 conversations each: every page boundary falls inside a tie.
    for (const at of ["2026-12-03T10:00:00Z", "2026-12-02T10:00:00Z", "2026-12-01T10:00:00Z"]) {
      const ids: string[] = [];
      for (let i = 0; i < 7; i++) ids.push(await conversation(at, [["visitor", `q${i}`]]));
      expected.push(...ids.sort().reverse()); // id desc within a timestamp
    }
    for (const limit of [1, 2, 3, 5, 7, 20, 21, 50]) {
      const ids = await allPages(limit);
      expect(ids).toEqual(expected);
      expect(new Set(ids).size).toBe(21);
    }
  });

  test("a page holds rows strictly before the cursor", async () => {
    const a = await conversation("2026-12-03T10:00:00Z");
    const b = await conversation("2026-12-02T10:00:00Z");
    const c = await conversation("2026-12-01T10:00:00Z");
    const [first] = await list(OWNER, { limit: 1 });
    expect(first!.id).toBe(a);
    expect((await list(OWNER, { before: [first!.created_at, first!.id] })).map((r) => r.id)).toEqual([b, c]);
  });

  test("only the given project's conversations", async () => {
    await conversation("2026-12-01T10:00:00Z", [["visitor", "mine"]]);
    await conversation("2026-12-02T10:00:00Z", [["visitor", "theirs"]], OTHER_PROJECT);
    expect((await list(OWNER)).map((r) => r.first_message_preview)).toEqual(["mine"]);
  });

  test("another owner gets zero rows (RLS)", async () => {
    await conversation("2026-12-01T10:00:00Z", [["visitor", "private"]]);
    expect(await list(OTHER)).toEqual([]);
    expect(await list(OTHER, { project: OTHER_PROJECT })).toEqual([]);
  });

  test("service_role (the server, after its ownership check) sees the project's rows", async () => {
    await conversation("2026-12-01T10:00:00Z", [["visitor", "hi"]]);
    const { rows } = await db.queryAs<Row>("service_role", null, "select * from list_conversations($1, null, null, 50)", [PROJECT]);
    expect(rows).toHaveLength(1);
  });

  test("anon can't execute it", async () => {
    await expect(list(null)).rejects.toThrow(DENIED);
  });

  test("PUBLIC and anon hold no EXECUTE; authenticated and service_role do", async () => {
    const { rows } = await db.admin.query<{ role: string; can: boolean }>(`
      select r as role, has_function_privilege(r, 'public.list_conversations(uuid, timestamptz, uuid, integer)', 'execute') as can
      from unnest(array['anon', 'authenticated', 'service_role']) r
    `);
    expect(Object.fromEntries(rows.map((r) => [r.role, r.can]))).toEqual({ anon: false, authenticated: true, service_role: true });
    const { rows: acl } = await db.admin.query<{ acl: string }>(
      "select proacl::text as acl from pg_proc where proname = 'list_conversations'",
    );
    expect(acl[0]!.acl).not.toMatch(/(^|[{,])=X/); // no grant to PUBLIC
  });

  test("SECURITY INVOKER with an empty search_path", async () => {
    const { rows } = await db.admin.query<{ secdef: boolean; config: string[] | null }>(
      "select prosecdef as secdef, proconfig as config from pg_proc where proname = 'list_conversations'",
    );
    expect(rows[0]).toEqual({ secdef: false, config: ['search_path=""'] });
  });

  test.each([
    ["only a created_at cursor", ["2026-12-01T10:00:00Z", null, 10], /both/],
    ["only an id cursor", [null, PROJECT, 10], /both/],
    ["a limit of 0", [null, null, 0], /p_limit/],
    ["a limit over 100", [null, null, 101], /p_limit/],
  ])("rejects %s", async (_name, [at, id, limit], error) => {
    await expect(
      db.queryAs("authenticated", OWNER, "select * from list_conversations($1, $2, $3, $4)", [PROJECT, at, id, limit]),
    ).rejects.toThrow(error);
  });
});
