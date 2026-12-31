import { MAX_KNOWLEDGE_FILE_BYTES } from "@repo/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { createSupabasePglite, type SupabasePglite } from "./supabase-pglite";

const OWNER = "user_a";
const OTHER = "user_b";
const PROJECT = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT = "00000000-0000-4000-8000-000000000002";
const MISSING = "00000000-0000-4000-8000-0000000000ff";
const DENIED = /permission denied/;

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

interface ClaimResult {
  status: string;
  type: string | null;
  storage_key: string | null;
}

/** Calls the claim the way finalize does: with the secret key. */
async function claim(project: string, source: string): Promise<ClaimResult> {
  const { rows } = await db.queryAs<ClaimResult>(
    "service_role",
    null,
    "select * from claim_knowledge_source($1, $2)",
    [project, source],
  );
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/** Inserts a source directly, `age` before now. Returns its id. */
async function addSource(opts: {
  project?: string;
  type?: "pdf" | "md" | "txt" | "text";
  status?: "uploading" | "processing" | "ready" | "failed";
  age?: string;
} = {}): Promise<string> {
  const { project = PROJECT, type = "pdf", status = "uploading", age = "0 seconds" } = opts;
  const { rows } = await db.admin.query<{ id: string }>(
    `insert into knowledge_sources (project_id, title, type, storage_key, status, created_at)
     values ($1, 'Doc', $2, $3, $4, now() - $5::interval) returning id`,
    [project, type, type === "text" ? null : `${project}/doc.${type}`, status, age],
  );
  return rows[0]!.id;
}

async function statusOf(source: string): Promise<string> {
  const { rows } = await db.admin.query<{ status: string }>(
    "select status from knowledge_sources where id = $1",
    [source],
  );
  return rows[0]!.status;
}

describe("knowledge bucket", () => {
  test("is private, 10 MB, and takes PDF, TXT and both Markdown types", async () => {
    const { rows } = await db.admin.query(
      "select id, name, public, file_size_limit::integer as file_size_limit, allowed_mime_types from storage.buckets",
    );
    expect(rows).toEqual([
      {
        id: "knowledge",
        name: "knowledge",
        public: false,
        file_size_limit: MAX_KNOWLEDGE_FILE_BYTES,
        allowed_mime_types: ["application/pdf", "text/plain", "text/markdown", "text/x-markdown"],
      },
    ]);
  });

  test("no storage.objects policies: only the service role touches files", async () => {
    const { rows } = await db.admin.query(
      "select polname from pg_policy where polrelid = 'storage.objects'::regclass",
    );
    expect(rows).toEqual([]);
  });
});

describe("claim_knowledge_source", () => {
  test("claims an upload once: uploading → processing, with its type and storage key", async () => {
    const source = await addSource({ type: "md" });
    expect(await claim(PROJECT, source)).toEqual({
      status: "ok",
      type: "md",
      storage_key: `${PROJECT}/doc.md`,
    });
    expect(await statusOf(source)).toBe("processing");
  });

  test("a second claim gets not_found and changes nothing", async () => {
    const source = await addSource();
    expect((await claim(PROJECT, source)).status).toBe("ok");
    expect(await claim(PROJECT, source)).toEqual({ status: "not_found", type: null, storage_key: null });
    expect(await statusOf(source)).toBe("processing");
  });

  test("another project's source gets not_found and stays uploading", async () => {
    const theirs = await addSource({ project: OTHER_PROJECT });
    expect((await claim(PROJECT, theirs)).status).toBe("not_found");
    expect(await statusOf(theirs)).toBe("uploading");
  });

  test("a missing source gets not_found", async () => {
    expect((await claim(PROJECT, MISSING)).status).toBe("not_found");
  });

  test("2 hours or older gets expired and stays uploading", async () => {
    const old = await addSource({ age: "2 hours 1 second" });
    expect(await claim(PROJECT, old)).toEqual({ status: "expired", type: null, storage_key: null });
    expect(await statusOf(old)).toBe("uploading");
  });

  test("just under 2 hours can still be claimed", async () => {
    const recent = await addSource({ age: "1 hour 59 minutes" });
    expect((await claim(PROJECT, recent)).status).toBe("ok");
  });

  test("an expired source of another project gets not_found, not expired", async () => {
    const theirs = await addSource({ project: OTHER_PROJECT, age: "3 hours" });
    expect((await claim(PROJECT, theirs)).status).toBe("not_found");
  });

  test.each(["processing", "ready", "failed"] as const)("a %s source gets not_found", async (status) => {
    const source = await addSource({ status });
    expect((await claim(PROJECT, source)).status).toBe("not_found");
    expect(await statusOf(source)).toBe(status);
  });

  test("pasted text (which starts as processing) can't be claimed", async () => {
    const text = await addSource({ type: "text", status: "processing" });
    expect((await claim(PROJECT, text)).status).toBe("not_found");
  });

  test.each(["anon", "authenticated"] as const)("%s can't execute it", async (role) => {
    const source = await addSource();
    await expect(
      db.queryAs(role, OWNER, "select * from claim_knowledge_source($1, $2)", [PROJECT, source]),
    ).rejects.toThrow(DENIED);
    expect(await statusOf(source)).toBe("uploading");
  });
});
