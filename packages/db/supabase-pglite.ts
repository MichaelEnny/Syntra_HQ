import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Results } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

/** Test only. An in-memory Postgres that behaves like a new Supabase project. */

const MIGRATIONS_DIR = new URL("../../supabase/migrations/", import.meta.url);

export type ApiRole = "anon" | "authenticated" | "service_role";

/**
 * What our migrations rely on in a Supabase project: the API roles, `auth.jwt()`,
 * the `extensions` schema, and the default privileges that hand every new object
 * in `public` to the API roles. Without those defaults, tests can't catch a
 * missing REVOKE.
 */
const SUPABASE_STUB = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema extensions;
  create schema auth;
  grant usage on schema public, extensions, auth to anon, authenticated, service_role;

  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb
  $$;

  alter default privileges in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public
    grant all on sequences to anon, authenticated, service_role;

  -- Supabase Storage's tables, cut down to the columns our migrations and tests use.
  -- As in a real project, RLS is on for storage.objects with no policies.
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key,
    name text not null unique,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz default now()
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
`;

export interface SupabasePglite {
  /** Runs as the database owner. Use it to set up data and to inspect the schema. */
  admin: PGlite;
  /**
   * Runs one query the way the Data API does: as `role`, with `clerkUserId` as
   * the token's `sub`. Changes are kept; a query that fails changes nothing.
   */
  queryAs<Row>(
    role: ApiRole,
    clerkUserId: string | null,
    sql: string,
    params?: unknown[],
  ): Promise<Results<Row>>;
  close(): Promise<void>;
}

export async function listMigrations(): Promise<string[]> {
  const files = await readdir(MIGRATIONS_DIR);
  return files.filter((file) => file.endsWith(".sql")).sort();
}

/** Starts a database and applies every migration in order. */
export async function createSupabasePglite(): Promise<SupabasePglite> {
  const admin = await PGlite.create({ extensions: { vector } });
  await admin.exec(SUPABASE_STUB);

  for (const file of await listMigrations()) {
    const sql = await readFile(new URL(file, MIGRATIONS_DIR), "utf8");
    try {
      await admin.transaction((tx) => tx.exec(sql));
    } catch (cause) {
      throw new Error(`Migration ${file} failed`, { cause });
    }
  }

  return {
    admin,
    queryAs: <Row>(
      role: ApiRole,
      clerkUserId: string | null,
      sql: string,
      params?: unknown[],
    ) =>
      admin.transaction(async (tx) => {
        const claims = clerkUserId === null ? { role } : { role, sub: clerkUserId };
        await tx.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify(claims),
        ]);
        await tx.exec(`set local role ${role}`);
        return tx.query<Row>(sql, params);
      }),
    close: () => admin.close(),
  };
}
