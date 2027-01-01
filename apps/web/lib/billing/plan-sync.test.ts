import type { Database } from "@repo/db";
import { createSupabasePglite, type SupabasePglite } from "@repo/db/supabase-pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { planChangeUserId, planFromSubscription, savePlan } from "./plan-sync";

const event = (type: string, data: unknown) => ({ type, data });
const itemData = (slug: string, payer: unknown = { user_id: "user_1" }) => ({ plan: { slug }, payer });

describe("planChangeUserId", () => {
  test.each(["subscriptionItem.active", "subscriptionItem.ended"])("%s for pro → the payer's user ID", (type) => {
    expect(planChangeUserId(event(type, itemData("pro")))).toBe("user_1");
  });

  test.each([
    ["canceled", event("subscriptionItem.canceled", itemData("pro"))],
    ["pastDue", event("subscriptionItem.pastDue", itemData("pro"))],
    ["upcoming", event("subscriptionItem.upcoming", itemData("pro"))],
    ["a free-plan item", event("subscriptionItem.active", itemData("free"))],
    ["another plan", event("subscriptionItem.active", itemData("pro_annual"))],
    ["a user event", event("user.created", { id: "user_1" })],
    ["a subscription event", event("subscription.active", itemData("pro"))],
    ["an organization payer", event("subscriptionItem.active", itemData("pro", { organization_id: "org_1" }))],
    ["no payer", event("subscriptionItem.active", { plan: { slug: "pro" } })],
    ["no plan", event("subscriptionItem.active", { payer: { user_id: "user_1" } })],
    ["no data", event("subscriptionItem.active", null)],
  ])("%s → ignored", (_name, evt) => {
    expect(planChangeUserId(evt)).toBeNull();
  });
});

describe("planFromSubscription", () => {
  const item = (slug: string | null, status: string) => ({ status, plan: slug ? { slug } : null });

  test.each(["active", "canceled", "past_due"])("a pro item that is %s → pro", (status) => {
    expect(planFromSubscription({ subscriptionItems: [item("free", "upcoming"), item("pro", status)] })).toBe("pro");
  });

  test.each(["ended", "abandoned", "incomplete", "upcoming", "expired"])("a pro item that is %s → free", (status) => {
    expect(planFromSubscription({ subscriptionItems: [item("pro", status), item("free", "active")] })).toBe("free");
  });

  test("no items, or only other plans → free", () => {
    expect(planFromSubscription({ subscriptionItems: [] })).toBe("free");
    expect(planFromSubscription({ subscriptionItems: [item("free", "active"), item(null, "active")] })).toBe("free");
  });
});

describe("savePlan request", () => {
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

  test("upserts the plan on the Clerk user ID, merging into an existing row", async () => {
    const { client, calls } = recordingClient(() => new Response(null, { status: 201 }));
    await savePlan(client, "user_1", "pro");
    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(new URL(call.url).pathname).toBe("/rest/v1/accounts");
    expect(new URL(call.url).searchParams.get("on_conflict")).toBe("clerk_user_id");
    expect(call.headers.get("prefer")).toContain("resolution=merge-duplicates");
    expect(JSON.parse(call.body!)).toEqual({ clerk_user_id: "user_1", plan: "pro" });
  });

  test("throws when the write fails", async () => {
    const { client } = recordingClient(() => Response.json({ message: "nope" }, { status: 500 }));
    await expect(savePlan(client, "user_1", "pro")).rejects.toThrow("Could not save the plan");
  });
});

// The SQL PostgREST runs for the upsert above, against our real schema and grants on pglite.
const SAVE_SQL =
  "insert into public.accounts (clerk_user_id, plan) values ($1, $2) on conflict (clerk_user_id) do update set plan = excluded.plan";

describe("plan write in the database", () => {
  let db: SupabasePglite;
  beforeAll(async () => {
    db = await createSupabasePglite();
  }, 60_000);
  afterAll(async () => db?.close());
  beforeEach(async () => {
    await db.admin.exec("delete from public.accounts");
  });

  const rows = async () =>
    (await db.admin.query<{ clerk_user_id: string; plan: string }>("select clerk_user_id, plan from public.accounts"))
      .rows;

  test("creates the row for a user who hasn't visited yet", async () => {
    await db.queryAs("service_role", null, SAVE_SQL, ["user_new", "pro"]);
    expect(await rows()).toEqual([{ clerk_user_id: "user_new", plan: "pro" }]);
  });

  test("updates an existing row, and a replay leaves the same value", async () => {
    await db.admin.query("insert into public.accounts (clerk_user_id) values ('user_1')");
    await db.queryAs("service_role", null, SAVE_SQL, ["user_1", "pro"]);
    await db.queryAs("service_role", null, SAVE_SQL, ["user_1", "pro"]);
    expect(await rows()).toEqual([{ clerk_user_id: "user_1", plan: "pro" }]);
    await db.queryAs("service_role", null, SAVE_SQL, ["user_1", "free"]);
    expect(await rows()).toEqual([{ clerk_user_id: "user_1", plan: "free" }]);
  });

  test("an owner can't set their own plan", async () => {
    await db.admin.query("insert into public.accounts (clerk_user_id) values ('user_1')");
    await expect(db.queryAs("authenticated", "user_1", SAVE_SQL, ["user_1", "pro"])).rejects.toThrow();
    await expect(
      db.queryAs("authenticated", "user_1", "update public.accounts set plan = 'pro'"),
    ).rejects.toThrow();
    expect(await rows()).toEqual([{ clerk_user_id: "user_1", plan: "free" }]);
  });
});
