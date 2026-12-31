import { PLAN_LIMITS, publicKeySchema } from "@repo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createSupabasePglite, type SupabasePglite } from "./supabase-pglite";

const OWNER = "user_a";
const OTHER = "user_b";
const PROJECT = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT = "00000000-0000-4000-8000-000000000002";
const MISSING = "00000000-0000-4000-8000-0000000000ff";
const DENIED = /permission denied/;
const DIMENSIONS = 1536;

/** A vector of zeros, except at the given positions. */
function vec(values: Record<number, number>): string {
  const v = Array<number>(DIMENSIONS).fill(0);
  for (const [i, x] of Object.entries(values)) v[Number(i)] = x;
  return `[${v.join(",")}]`;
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

/** Calls a function the way the server does: with the secret key. */
async function call<Row>(sql: string, params: unknown[] = []): Promise<Row[]> {
  return (await db.queryAs<Row>("service_role", null, sql, params)).rows;
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await db.admin.query<{ n: number }>(sql, params);
  return rows[0]!.n;
}

interface CreateProjectResult {
  status: string;
  project_id: string | null;
  public_key: string | null;
}
const createProject = (owner: string, limit: number) =>
  call<CreateProjectResult>("select * from create_project($1, 'New', $2)", [owner, limit]);

const reserveSource = (project: string, limit: number, type = "pdf") =>
  call<{ status: string; source_id: string | null }>(
    "select * from reserve_knowledge_source($1, 'Doc', $2, $3, $4)",
    [project, type, type === "text" ? null : `${project}/file`, limit],
  );

const consumeMessage = (project: string, limit: number) =>
  call<{ status: string; messages_used: number | null }>(
    "select status, messages_used from consume_message($1, $2)",
    [project, limit],
  );

const saveChatTurn = (project: string, conversation: string | null) =>
  call<{ status: string; conversation_id: string | null }>(
    `select * from save_chat_turn($1, gen_random_uuid(), 'Hi', 'Hello', $2)`,
    [project, conversation],
  );

describe("create_project", () => {
  test("creates the project with its default widget config and a valid public key", async () => {
    await db.admin.exec("delete from projects");
    const [result] = await createProject(OWNER, PLAN_LIMITS.free.projects);
    expect(result!.status).toBe("ok");
    expect(publicKeySchema.safeParse(result!.public_key).success).toBe(true);
    expect(
      await count(
        `select count(*)::int as n from projects p join widget_configs w on w.project_id = p.id
         where p.id = $1 and p.owner_id = $2 and p.public_key = $3`,
        [result!.project_id, OWNER, result!.public_key],
      ),
    ).toBe(1);
  });

  test("public keys differ each time", async () => {
    const keys = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const [result] = await createProject(OTHER, 100);
      keys.add(result!.public_key!);
    }
    expect(keys.size).toBe(20);
  });

  test("refuses the 2nd project on Free", async () => {
    // OWNER already has one project.
    expect(await createProject(OWNER, PLAN_LIMITS.free.projects)).toEqual([
      { status: "limit_reached", project_id: null, public_key: null },
    ]);
    expect(await count(`select count(*)::int as n from projects where owner_id = '${OWNER}'`)).toBe(1);
  });

  test("refuses the 6th project on Pro", async () => {
    for (let i = 2; i <= PLAN_LIMITS.pro.projects; i++) {
      expect((await createProject(OTHER, PLAN_LIMITS.pro.projects))[0]!.status).toBe("ok");
    }
    expect((await createProject(OTHER, PLAN_LIMITS.pro.projects))[0]!.status).toBe("limit_reached");
    expect(await count(`select count(*)::int as n from projects where owner_id = '${OTHER}'`)).toBe(
      PLAN_LIMITS.pro.projects,
    );
  });

  test("an unknown account is not_found", async () => {
    expect((await createProject("user_missing", 5))[0]!.status).toBe("not_found");
  });
});

describe("reserve_knowledge_source", () => {
  test("a file starts as uploading, pasted text as processing", async () => {
    const [file] = await reserveSource(PROJECT, 25, "pdf");
    const [text] = await reserveSource(PROJECT, 25, "text");
    const { rows } = await db.admin.query(
      "select id, status from knowledge_sources order by status desc",
    );
    expect(rows).toEqual([
      { id: file!.source_id, status: "uploading" },
      { id: text!.source_id, status: "processing" },
    ]);
  });

  test("refuses the 4th source on Free", async () => {
    for (let i = 0; i < PLAN_LIMITS.free.knowledgeSources; i++) {
      expect((await reserveSource(PROJECT, PLAN_LIMITS.free.knowledgeSources))[0]!.status).toBe("ok");
    }
    expect(await reserveSource(PROJECT, PLAN_LIMITS.free.knowledgeSources)).toEqual([
      { status: "limit_reached", source_id: null },
    ]);
  });

  test("refuses the 26th source on Pro", async () => {
    for (let i = 0; i < PLAN_LIMITS.pro.knowledgeSources; i++) {
      expect((await reserveSource(OTHER_PROJECT, PLAN_LIMITS.pro.knowledgeSources))[0]!.status).toBe(
        "ok",
      );
    }
    expect((await reserveSource(OTHER_PROJECT, PLAN_LIMITS.pro.knowledgeSources))[0]!.status).toBe(
      "limit_reached",
    );
  });

  test("sources in every status count", async () => {
    await db.admin.exec(`
      insert into knowledge_sources (project_id, title, type, status) values
        ('${PROJECT}', 'A', 'text', 'ready'),
        ('${PROJECT}', 'B', 'text', 'failed'),
        ('${PROJECT}', 'C', 'pdf', 'uploading');
    `);
    expect((await reserveSource(PROJECT, 3))[0]!.status).toBe("limit_reached");
  });

  test("an upload reservation older than 2 hours no longer counts", async () => {
    await db.admin.exec(`
      insert into knowledge_sources (project_id, title, type, status, created_at) values
        ('${PROJECT}', 'Recent', 'pdf', 'uploading', now() - interval '119 minutes'),
        ('${PROJECT}', 'Old ready', 'pdf', 'ready', now() - interval '3 days'),
        ('${PROJECT}', 'Stale', 'pdf', 'uploading', now() - interval '121 minutes');
    `);
    expect((await reserveSource(PROJECT, 3))[0]!.status).toBe("ok");
    expect((await reserveSource(PROJECT, 3))[0]!.status).toBe("limit_reached");
  });

  test("an unknown project is not_found", async () => {
    expect((await reserveSource(MISSING, 3))[0]!.status).toBe("not_found");
  });
});

describe("consume_message", () => {
  test("counts each message and refuses message 101 on Free, leaving the count at 100", async () => {
    const limit = PLAN_LIMITS.free.messagesPerMonth;
    for (let i = 1; i <= limit; i++) {
      expect(await consumeMessage(PROJECT, limit)).toEqual([{ status: "ok", messages_used: i }]);
    }
    expect(await consumeMessage(PROJECT, limit)).toEqual([
      { status: "limit_reached", messages_used: 100 },
    ]);
    expect(await count(`select messages_used as n from projects where id = '${PROJECT}'`)).toBe(100);
  });

  test("starts again from 0 in a new calendar month (UTC)", async () => {
    await db.admin.exec(`
      update projects set messages_used = 100,
        period_start = date_trunc('month', now(), 'UTC') - interval '1 month'
      where id = '${PROJECT}';
    `);
    expect(await consumeMessage(PROJECT, PLAN_LIMITS.free.messagesPerMonth)).toEqual([
      { status: "ok", messages_used: 1 },
    ]);
    const { rows } = await db.admin.query(
      `select messages_used, period_start = date_trunc('month', now(), 'UTC') as this_month
       from projects where id = $1`,
      [PROJECT],
    );
    expect(rows).toEqual([{ messages_used: 1, this_month: true }]);
  });

  test("a project at its limit this month stays refused", async () => {
    await db.admin.exec(`update projects set messages_used = 100 where id = '${PROJECT}'`);
    expect((await consumeMessage(PROJECT, PLAN_LIMITS.free.messagesPerMonth))[0]!.status).toBe(
      "limit_reached",
    );
  });

  test("an unknown project is not_found", async () => {
    expect(await consumeMessage(MISSING, 100)).toEqual([{ status: "not_found", messages_used: null }]);
  });
});

describe("save_chat_turn", () => {
  test("creates the conversation on the first message, then adds to it", async () => {
    const [first] = await saveChatTurn(PROJECT, null);
    expect(first!.status).toBe("ok");
    const [second] = await saveChatTurn(PROJECT, first!.conversation_id);
    expect(second).toEqual({ status: "ok", conversation_id: first!.conversation_id });

    const { rows } = await db.admin.query(
      `select c.project_id, m.role, m.body from messages m
       join conversations c on c.id = m.conversation_id order by m.created_at`,
    );
    expect(rows).toEqual(
      Array(2)
        .fill([
          { project_id: PROJECT, role: "visitor", body: "Hi" },
          { project_id: PROJECT, role: "bot", body: "Hello" },
        ])
        .flat(),
    );
  });

  test("refuses another project's conversation and saves nothing", async () => {
    const [theirs] = await saveChatTurn(OTHER_PROJECT, null);
    expect(await saveChatTurn(PROJECT, theirs!.conversation_id)).toEqual([
      { status: "not_found", conversation_id: null },
    ]);
    expect(await count("select count(*)::int as n from messages")).toBe(2);
  });

  test("an unknown project or conversation is not_found", async () => {
    expect((await saveChatTurn(MISSING, null))[0]!.status).toBe("not_found");
    expect((await saveChatTurn(PROJECT, MISSING))[0]!.status).toBe("not_found");
    expect(await count("select count(*)::int as n from conversations")).toBe(0);
  });
});

describe("match_chunks", () => {
  const QUESTION = vec({ 0: 1 });

  /** Adds a source and its chunks; chunk i is `embeddings[i]`. */
  async function addSource(project: string, status: string, embeddings: string[]) {
    const { rows } = await db.admin.query<{ id: string }>(
      `insert into knowledge_sources (project_id, title, type, status)
       values ($1, 'Doc', 'text', $2) returning id`,
      [project, status],
    );
    const source = rows[0]!.id;
    for (const [i, embedding] of embeddings.entries()) {
      await db.admin.query(
        `insert into knowledge_chunks (project_id, source_id, content, embedding)
         values ($1, $2, $3, $4)`,
        [project, source, `${status} ${i}`, embedding],
      );
    }
  }

  /**
   * Runs `sql` as service_role with the planner pushed towards the HNSW index:
   * no sequential scans, and sorting priced so high that an index that returns
   * rows already in distance order wins.
   */
  async function withIndexes<Row>(sql: string, params: unknown[]): Promise<Row[]> {
    return db.admin.transaction(async (tx) => {
      await tx.exec(
        "set local enable_seqscan = off; set local enable_sort = off; set local role service_role",
      );
      return (await tx.query<Row>(sql, params)).rows;
    });
  }

  beforeEach(async () => {
    // Mine: 6 ready chunks, each a little further from the question than the last.
    await addSource(
      PROJECT,
      "ready",
      [1, 2, 3, 4, 5, 6].map((j) => vec({ 0: 1, [1000 + j]: 1 + j / 10 })),
    );
    // Mine, but not ready: exactly on the question. Must never come back.
    for (const status of ["uploading", "processing", "failed"]) {
      await addSource(PROJECT, status, [QUESTION]);
    }
    // Theirs: 250 chunks, all far closer to the question than any of mine.
    await addSource(
      OTHER_PROJECT,
      "ready",
      Array.from({ length: 250 }, (_, k) => vec({ 0: 1, [1 + k]: 0.001 * (1 + (k % 7)) })),
    );
    await db.admin.exec("analyze knowledge_chunks; analyze knowledge_sources");
  });

  test("returns this project's 5 closest ready chunks, nearest first", async () => {
    const rows = await call<{ content: string; distance: number }>(
      "select content, distance from match_chunks($1, $2)",
      [PROJECT, QUESTION],
    );
    expect(rows.map((row) => row.content)).toEqual(["ready 0", "ready 1", "ready 2", "ready 3", "ready 4"]);
    const distances = rows.map((row) => row.distance);
    expect([...distances].sort((x, y) => x - y)).toEqual(distances);
  });

  test("still returns this project's own 5 when the planner prefers the HNSW index", async () => {
    // The trap: a plain index query sees only ~40 neighbours, all of them theirs.
    const naive = await withIndexes<{ project_id: string }>(
      `select project_id from knowledge_chunks where project_id = $1
       order by embedding operator(extensions.<=>) $2::extensions.vector limit 5`,
      [PROJECT, QUESTION],
    );
    const plan = await withIndexes<{ "QUERY PLAN": string }>(
      `explain select project_id from knowledge_chunks where project_id = $1
       order by embedding operator(extensions.<=>) $2::extensions.vector limit 5`,
      [PROJECT, QUESTION],
    );
    const usesHnsw = plan.some((row) => row["QUERY PLAN"].includes("knowledge_chunks_embedding_idx"));
    expect(usesHnsw).toBe(true);
    expect(naive.length).toBeLessThan(5);

    const rows = await withIndexes<{ content: string }>(
      "select content from match_chunks($1, $2)",
      [PROJECT, QUESTION],
    );
    expect(rows.map((row) => row.content)).toEqual(["ready 0", "ready 1", "ready 2", "ready 3", "ready 4"]);
  });

  test("never returns another project's chunks", async () => {
    for (const [project, expected] of [
      [PROJECT, 5],
      [OTHER_PROJECT, 5],
    ] as const) {
      const rows = await withIndexes<{ id: string }>("select id from match_chunks($1, $2)", [
        project,
        QUESTION,
      ]);
      expect(rows).toHaveLength(expected);
      expect(
        await count(
          "select count(*)::int as n from knowledge_chunks where id = any($1) and project_id <> $2",
          [rows.map((row) => row.id), project],
        ),
      ).toBe(0);
    }
  });

  test("an unknown project gets no rows", async () => {
    expect(await call("select * from match_chunks($1, $2)", [MISSING, QUESTION])).toEqual([]);
  });
});

describe("function access", () => {
  const CALLS = [
    `select * from create_project('${OWNER}', 'New', 5)`,
    `select * from reserve_knowledge_source('${PROJECT}', 'Doc', 'text', null, 25)`,
    `select * from consume_message('${PROJECT}', 2000)`,
    `select * from save_chat_turn('${PROJECT}', gen_random_uuid(), 'Hi', 'Hello')`,
    `select * from match_chunks('${PROJECT}', '${vec({ 0: 1 })}')`,
    `select * from claim_knowledge_source('${PROJECT}', '${MISSING}')`,
  ];

  test.each(["anon", "authenticated"] as const)("%s can't execute any of them", async (role) => {
    for (const sql of CALLS) {
      await expect(db.queryAs(role, OWNER, sql), sql).rejects.toThrow(DENIED);
    }
  });

  test("service_role can execute all of them", async () => {
    for (const sql of CALLS) await call(sql);
  });

  test("only service_role holds EXECUTE (plus authenticated on list_conversations), and each is SECURITY INVOKER with an empty search_path", async () => {
    const { rows } = await db.admin.query(
      `select p.proname, p.prosecdef, p.proconfig,
              array(select case x.grantee when 0 then 'public' else x.grantee::regrole::text end
                    from aclexplode(p.proacl) x where x.grantee <> p.proowner order by 1) as grantees
       from pg_proc p where p.pronamespace = 'public'::regnamespace order by p.proname`,
    );
    expect(rows).toEqual(
      [
        "claim_knowledge_source",
        "consume_message",
        "create_project",
        "list_conversations",
        "match_chunks",
        "reserve_knowledge_source",
        "save_chat_turn",
      ].map(
        (proname) => ({
          proname,
          prosecdef: false,
          proconfig: ['search_path=""'],
          // list_conversations runs with the owner's token, under RLS.
          grantees: proname === "list_conversations" ? ["authenticated", "service_role"] : ["service_role"],
        }),
      ),
    );
  });
});
