import type { Database } from "@repo/db";
import { createSupabasePglite, type SupabasePglite } from "@repo/db/supabase-pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { ensureAccount, readPlan } from "./accounts";

/** A supabase-js client whose requests are recorded and answered with `reply`. */
function recordingClient(reply: () => Response) {
  const calls: { method: string; url: string; headers: Headers; body: string | null }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? "GET",
      url: String(input),
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? init.body : null,
    });
    return reply();
  });
  const client = createClient<Database>("https://dev.supabase.test", "sb_test_key", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { client, calls };
}

describe("ensureAccount request", () => {
  test("inserts only the Clerk user ID, and skips the row if it exists", async () => {
    const { client, calls } = recordingClient(() => new Response(null, { status: 201 }));
    await ensureAccount(client, "user_123");

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(new URL(call.url).pathname).toBe("/rest/v1/accounts");
    expect(new URL(call.url).searchParams.get("on_conflict")).toBe("clerk_user_id");
    // ON CONFLICT DO NOTHING, not an update: an existing plan is never touched.
    expect(call.headers.get("prefer")).toContain("resolution=ignore-duplicates");
    expect(call.headers.get("prefer")).not.toContain("merge-duplicates");
    expect(JSON.parse(call.body!)).toEqual({ clerk_user_id: "user_123" });
  });

  test("throws when the insert fails", async () => {
    const { client } = recordingClient(() =>
      Response.json({ message: "permission denied", code: "42501" }, { status: 403 }),
    );
    await expect(ensureAccount(client, "user_123")).rejects.toThrow("Could not create the account");
  });
});

describe("readPlan request", () => {
  test("selects the plan with no owner filter: RLS picks the row", async () => {
    const { client, calls } = recordingClient(() => Response.json({ plan: "free" }));
    expect(await readPlan(client)).toBe("free");
    const url = new URL(calls[0]!.url);
    expect(url.pathname).toBe("/rest/v1/accounts");
    expect([...url.searchParams.keys()]).toEqual(["select"]);
    expect(url.searchParams.get("select")).toBe("plan");
  });

  test.each([
    ["no row", () => new Response(null, { status: 406 })],
    ["an unknown plan", () => Response.json({ plan: "gold" })],
  ])("throws on %s", async (_name, reply) => {
    const { client } = recordingClient(reply);
    await expect(readPlan(client)).rejects.toThrow();
  });
});

// The SQL PostgREST runs for an upsert with `ignoreDuplicates`, checked against our real
// schema, grants and RLS on pglite.
const ENSURE_SQL =
  "insert into public.accounts (clerk_user_id) values ($1) on conflict (clerk_user_id) do nothing";

describe("account row in the database", () => {
  let db: SupabasePglite;
  beforeAll(async () => {
    db = await createSupabasePglite();
  }, 60_000);
  afterAll(async () => db?.close());
  beforeEach(async () => {
    await db.admin.exec("delete from public.accounts");
  });

  const rows = async () =>
    (await db.admin.query<{ clerk_user_id: string; plan: string }>("select clerk_user_id, plan from public.accounts")).rows;

  test("the first visit creates one free account", async () => {
    await db.queryAs("service_role", null, ENSURE_SQL, ["user_new"]);
    expect(await rows()).toEqual([{ clerk_user_id: "user_new", plan: "free" }]);
  });

  test("more visits, and two at once, still leave one row", async () => {
    await db.queryAs("service_role", null, ENSURE_SQL, ["user_new"]);
    await Promise.all([
      db.queryAs("service_role", null, ENSURE_SQL, ["user_new"]),
      db.queryAs("service_role", null, ENSURE_SQL, ["user_new"]),
    ]);
    expect(await rows()).toHaveLength(1);
  });

  test("an existing pro account stays pro after another visit", async () => {
    await db.admin.query("insert into public.accounts (clerk_user_id, plan) values ('user_pro', 'pro')");
    await db.queryAs("service_role", null, ENSURE_SQL, ["user_pro"]);
    expect(await rows()).toEqual([{ clerk_user_id: "user_pro", plan: "pro" }]);
  });

  test("an owner can't create their own account; only the service role can", async () => {
    await expect(db.queryAs("authenticated", "user_x", ENSURE_SQL, ["user_x"])).rejects.toThrow();
    expect(await rows()).toEqual([]);
  });

  test("the plan read sees only the caller's own account", async () => {
    await db.admin.query("insert into public.accounts (clerk_user_id, plan) values ('user_a', 'pro'), ('user_b', 'free')");
    const read = await db.queryAs<{ plan: string }>("authenticated", "user_b", "select plan from public.accounts");
    expect(read.rows).toEqual([{ plan: "free" }]);
  });
});
