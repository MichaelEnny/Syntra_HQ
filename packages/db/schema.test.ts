import {
  DEFAULT_WIDGET_CONFIG,
  KNOWLEDGE_SOURCE_STATUSES,
  KNOWLEDGE_SOURCE_TYPES,
  MAX_PROJECT_NAME_CHARS,
  MESSAGE_ROLES,
  PLANS,
  WIDGET_ANIMATIONS,
  WIDGET_POSITIONS,
} from "@repo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  createSupabasePglite,
  listMigrations,
  type ApiRole,
  type SupabasePglite,
} from "./supabase-pglite";

const TABLES = [
  "accounts",
  "projects",
  "widget_configs",
  "knowledge_sources",
  "knowledge_chunks",
  "conversations",
  "messages",
] as const;
type Table = (typeof TABLES)[number];

const A = "user_a";
const DENIED = /permission denied/;
const VECTOR = `[${Array(1536).fill(0.1).join(",")}]`;

/** Fixed ids: owner A's rows end in `a`, owner B's in `b`. */
const id = (table: number, owner: "a" | "b") =>
  `00000000-0000-4000-8000-0000000000${table}${owner}`;
const PROJECT = { a: id(1, "a"), b: id(1, "b") };
const SOURCE = { a: id(2, "a"), b: id(2, "b") };
const CONVERSATION = { a: id(3, "a"), b: id(3, "b") };

let db: SupabasePglite;

beforeAll(async () => {
  db = await createSupabasePglite();
}, 60_000);
afterAll(() => db?.close());

beforeEach(async () => {
  await db.admin.exec("truncate public.accounts cascade");
  for (const owner of ["a", "b"] as const) {
    await db.admin.exec(`
      insert into accounts (clerk_user_id) values ('user_${owner}');
      insert into projects (id, owner_id, name, public_key)
        values ('${PROJECT[owner]}', 'user_${owner}', 'Project ${owner}', 'pk_${owner}');
      insert into widget_configs (project_id) values ('${PROJECT[owner]}');
      insert into knowledge_sources (id, project_id, title, type, status)
        values ('${SOURCE[owner]}', '${PROJECT[owner]}', 'FAQ', 'text', 'ready');
      insert into knowledge_chunks (project_id, source_id, content, embedding)
        values ('${PROJECT[owner]}', '${SOURCE[owner]}', 'Text ${owner}', '${VECTOR}');
      insert into conversations (id, project_id, visitor_id)
        values ('${CONVERSATION[owner]}', '${PROJECT[owner]}', gen_random_uuid());
      insert into messages (conversation_id, role, body)
        values ('${CONVERSATION[owner]}', 'visitor', 'Hi from ${owner}');
    `);
  }
});

async function countRows(table: Table): Promise<number> {
  const { rows } = await db.admin.query<{ n: number }>(
    `select count(*)::int as n from ${table}`,
  );
  return rows[0]!.n;
}

/** The column that ties a row to its owner, and its value for owner A. */
const OWNED_BY: Record<Table, { column: string; a: string }> = {
  accounts: { column: "clerk_user_id", a: A },
  projects: { column: "id", a: PROJECT.a },
  widget_configs: { column: "project_id", a: PROJECT.a },
  knowledge_sources: { column: "project_id", a: PROJECT.a },
  knowledge_chunks: { column: "project_id", a: PROJECT.a },
  conversations: { column: "project_id", a: PROJECT.a },
  messages: { column: "conversation_id", a: CONVERSATION.a },
};

/** A valid new row for owner A, so only the access rules can refuse it. */
const INSERT: Record<Table, string> = {
  accounts: `insert into accounts (clerk_user_id) values ('user_new')`,
  projects: `insert into projects (owner_id, name, public_key) values ('${A}', 'New', 'pk_new')`,
  widget_configs: `insert into widget_configs (project_id) values ('${PROJECT.a}')
    on conflict do nothing`,
  knowledge_sources: `insert into knowledge_sources (project_id, title, type, status)
    values ('${PROJECT.a}', 'New', 'text', 'ready')`,
  knowledge_chunks: `insert into knowledge_chunks (project_id, source_id, content, embedding)
    values ('${PROJECT.a}', '${SOURCE.a}', 'New', '${VECTOR}')`,
  conversations: `insert into conversations (project_id, visitor_id)
    values ('${PROJECT.a}', gen_random_uuid())`,
  messages: `insert into messages (conversation_id, role, body)
    values ('${CONVERSATION.a}', 'bot', 'New')`,
};

async function getColumns(table: Table): Promise<string[]> {
  const { rows } = await db.admin.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1`,
    [table],
  );
  return rows.map((row) => row.column_name);
}

describe("schema", () => {
  test("migration files are named <UTC timestamp>_<name>.sql", async () => {
    const files = await listMigrations();
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(file).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });

  test("this file covers every table in public", async () => {
    const { rows } = await db.admin.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public'",
    );
    expect(rows.map((row) => row.tablename).sort()).toEqual([...TABLES].sort());
  });

  test("RLS is on for every table in public", async () => {
    const { rows } = await db.admin.query(
      `select relname from pg_class
       where relnamespace = 'public'::regnamespace and relkind in ('r', 'p')
         and not relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  test("a default widget config equals DEFAULT_WIDGET_CONFIG", async () => {
    const { rows } = await db.admin.query(
      `select button_color as "buttonColor", position, label, animation,
              header_text as "headerText", show_badge as "showBadge"
       from widget_configs where project_id = $1`,
      [PROJECT.a],
    );
    expect(rows).toEqual([DEFAULT_WIDGET_CONFIG]);
  });

  test("a new project starts with no usage, on the first of the month (UTC)", async () => {
    const { rows } = await db.admin.query(
      `select messages_used,
              period_start = date_trunc('month', now(), 'UTC') as starts_this_month
       from projects where id = $1`,
      [PROJECT.a],
    );
    expect(rows).toEqual([{ messages_used: 0, starts_this_month: true }]);
  });

  test.each([
    ["accounts", "plan", PLANS],
    ["widget_configs", "position", WIDGET_POSITIONS],
    ["widget_configs", "animation", WIDGET_ANIMATIONS],
    ["knowledge_sources", "type", KNOWLEDGE_SOURCE_TYPES],
    ["knowledge_sources", "status", KNOWLEDGE_SOURCE_STATUSES],
    ["messages", "role", MESSAGE_ROLES],
  ] as const)("%s.%s accepts only the values in packages/shared", async (table, column, values) => {
    for (const value of values) {
      await db.admin.query(`update ${table} set ${column} = $1`, [value]);
    }
    await expect(
      db.admin.query(`update ${table} set ${column} = 'other'`),
    ).rejects.toThrow(/check constraint/);
  });

  test("a project name is 1 to 100 characters and not blank", async () => {
    const rename = (name: string) =>
      db.admin.query("update projects set name = $1", [name]);
    await rename("x".repeat(MAX_PROJECT_NAME_CHARS));
    for (const name of ["", "  \n", "x".repeat(MAX_PROJECT_NAME_CHARS + 1)]) {
      await expect(rename(name)).rejects.toThrow(/check constraint/);
    }
  });

  test("pasted text can't have a storage key", async () => {
    await expect(
      db.admin.query("update knowledge_sources set storage_key = 'x'"),
    ).rejects.toThrow(/check constraint/);
  });

  test("a chunk can't point at another project's source", async () => {
    await expect(
      db.admin.query(
        `insert into knowledge_chunks (project_id, source_id, content, embedding)
         values ($1, $2, 'x', $3)`,
        [PROJECT.a, SOURCE.b, VECTOR],
      ),
    ).rejects.toThrow(/foreign key/);
  });

  test("deleting a source deletes its chunks", async () => {
    await db.admin.query("delete from knowledge_sources where id = $1", [SOURCE.a]);
    expect(await countRows("knowledge_chunks")).toBe(1);
  });
});

describe.each(TABLES)("access to %s", (table) => {
  test("anon can't read or write", async () => {
    const [column] = await getColumns(table);
    for (const sql of [
      `select * from ${table}`,
      INSERT[table],
      `update ${table} set ${column} = ${column}`,
      `delete from ${table}`,
    ]) {
      await expect(db.queryAs("anon", null, sql), sql).rejects.toThrow(DENIED);
    }
  });

  test("an owner sees only their own rows", async () => {
    const { column, a } = OWNED_BY[table];
    const { rows } = await db.queryAs<Record<string, unknown>>(
      "authenticated",
      A,
      `select * from ${table}`,
    );
    expect(rows.map((row) => row[column])).toEqual([a]);
  });

  test("a signed-in user with no data, or a token without a user, sees nothing", async () => {
    for (const user of ["user_c", null]) {
      const { rows } = await db.queryAs("authenticated", user, `select * from ${table}`);
      expect(rows).toEqual([]);
    }
  });

  test("an owner can't insert", async () => {
    await expect(db.queryAs("authenticated", A, INSERT[table])).rejects.toThrow(DENIED);
    // The same statement is valid SQL, so the refusal came from the access rules.
    await db.queryAs("service_role", null, INSERT[table]);
  });

  test("an owner can't update any column except projects.name", async () => {
    const columns = await getColumns(table);
    expect(columns.length).toBeGreaterThan(0);
    for (const column of columns) {
      if (table === "projects" && column === "name") continue;
      await expect(
        db.queryAs("authenticated", A, `update ${table} set ${column} = ${column}`),
        column,
      ).rejects.toThrow(DENIED);
    }
  });

  test.runIf(table !== "projects")("an owner can't delete rows directly", async () => {
    await expect(
      db.queryAs("authenticated", A, `delete from ${table}`),
    ).rejects.toThrow(DENIED);
  });

  test.each<ApiRole>(["anon", "authenticated", "service_role"])(
    "%s can't truncate",
    async (role) => {
      await expect(
        db.queryAs(role, role === "authenticated" ? A : null, `truncate ${table} cascade`),
      ).rejects.toThrow(DENIED);
    },
  );

  test("API roles hold exactly the expected privileges", async () => {
    const { rows } = await db.admin.query<{ grant: string }>(
      `select a.grantee::regrole || ' ' || lower(a.privilege_type) as grant
       from pg_class c, aclexplode(c.relacl) a
       where c.oid = $1::regclass and a.grantee <> c.relowner
       order by 1`,
      [`public.${table}`],
    );
    expect(rows.map((row) => row.grant)).toEqual([
      ...(table === "projects" ? ["authenticated delete"] : []),
      "authenticated select",
      "service_role delete",
      "service_role insert",
      "service_role select",
      "service_role update",
    ]);
  });
});

describe("owner actions on projects", () => {
  const names = async () =>
    (await db.admin.query("select name from projects order by public_key")).rows;

  test("an owner can rename only their own project", async () => {
    const result = await db.queryAs("authenticated", A, "update projects set name = 'Renamed'");
    expect(result.affectedRows).toBe(1);
    expect(await names()).toEqual([{ name: "Renamed" }, { name: "Project b" }]);

    const other = await db.queryAs(
      "authenticated",
      A,
      "update projects set name = 'Stolen' where id = $1",
      [PROJECT.b],
    );
    expect(other.affectedRows).toBe(0);
    expect(await names()).toEqual([{ name: "Renamed" }, { name: "Project b" }]);
  });

  test("an owner can delete their project, and everything in it goes too", async () => {
    const result = await db.queryAs(
      "authenticated",
      A,
      "delete from projects where id = $1",
      [PROJECT.a],
    );
    expect(result.affectedRows).toBe(1);
    expect(await countRows("accounts")).toBe(2);
    for (const table of TABLES.filter((name) => name !== "accounts")) {
      expect(await countRows(table), table).toBe(1);
      const { column, a } = OWNED_BY[table];
      const { rows } = await db.admin.query(`select 1 from ${table} where ${column} = $1`, [a]);
      expect(rows, table).toEqual([]);
    }
  });

  test("an owner can't delete someone else's project", async () => {
    const result = await db.queryAs(
      "authenticated",
      A,
      "delete from projects where id = $1",
      [PROJECT.b],
    );
    expect(result.affectedRows).toBe(0);
    for (const table of TABLES) expect(await countRows(table), table).toBe(2);
  });
});

describe("RLS helpers", () => {
  test.each(["owned_project_ids", "owned_conversation_ids"])(
    "only signed-in owners can call %s",
    async (name) => {
      const sql = `select * from private.${name}()`;
      expect((await db.queryAs("authenticated", A, sql)).rows).toHaveLength(1);
      await expect(db.queryAs("anon", null, sql)).rejects.toThrow(DENIED);
    },
  );

  // Checked apart from the call above, which the schema alone would refuse.
  test("only authenticated has USAGE on private and EXECUTE on the helpers", async () => {
    const { rows } = await db.admin.query<{ grant: string }>(
      `select a.grantee || ' ' || a.privilege_type as grant from (
         select case x.grantee when 0 then 'public' else x.grantee::regrole::text end as grantee,
                lower(x.privilege_type) as privilege_type
         from pg_namespace n, aclexplode(n.nspacl) x
         where n.nspname = 'private' and x.grantee <> n.nspowner
         union all
         select case x.grantee when 0 then 'public' else x.grantee::regrole::text end,
                lower(x.privilege_type) || ' ' || p.proname
         from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
         where p.pronamespace = 'private'::regnamespace and x.grantee <> p.proowner
       ) a order by 1`,
    );
    expect(rows.map((row) => row.grant)).toEqual([
      "authenticated execute owned_conversation_ids",
      "authenticated execute owned_project_ids",
      "authenticated usage",
    ]);
  });

  test("API roles can't call any function in public, except the owner's list_conversations", async () => {
    const { rows } = await db.admin.query(
      `select p.proname, r.rolname
       from pg_proc p, pg_roles r
       where p.pronamespace = 'public'::regnamespace
         and r.rolname in ('anon', 'authenticated')
         and has_function_privilege(r.oid, p.oid, 'execute')
       order by 1, 2`,
    );
    // list_conversations is SECURITY INVOKER: the owner's RLS scopes it (§6.7).
    expect(rows).toEqual([{ proname: "list_conversations", rolname: "authenticated" }]);
  });
});
