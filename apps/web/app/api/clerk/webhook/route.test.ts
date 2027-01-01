import { createHmac, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/** A test signing secret in Clerk's `whsec_<base64>` form. Never a real one. */
const SECRET = `whsec_${randomBytes(24).toString("base64")}`;

interface Item {
  status: string;
  plan: { slug: string } | null;
}

const state = vi.hoisted(() => ({
  /** accounts rows: clerk_user_id → plan. */
  accounts: new Map<string, string>(),
  /** What Clerk's Backend API says each user's subscription holds now. */
  subscriptions: new Map<string, Item[]>(),
  subscriptionCalls: [] as string[],
  failWrite: false,
  /** Thrown by Clerk's API when set. */
  clerkError: null as unknown,
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({
    billing: {
      getUserBillingSubscription: async (userId: string) => {
        state.subscriptionCalls.push(userId);
        if (state.clerkError !== null) throw state.clerkError;
        const items = state.subscriptions.get(userId);
        if (!items) throw new Error("not found");
        return { subscriptionItems: items };
      },
    },
  }),
}));

vi.mock("../../../../lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      upsert: async (row: { clerk_user_id: string; plan: string }, options: { onConflict: string }) => {
        expect(table).toBe("accounts");
        expect(options).toEqual({ onConflict: "clerk_user_id" });
        if (state.failWrite) return { error: { message: "down" } };
        state.accounts.set(row.clerk_user_id, row.plan);
        return { error: null };
      },
    }),
  }),
}));

const { POST } = await import("./route");

const USER = "user_payer";
const URL_ = "https://app.example/api/clerk/webhook";

let eventCount = 0;

/** A subscription item event in Clerk's shape. */
function itemEvent(type: string, planSlug: string, userId: string | null = USER) {
  return {
    type,
    object: "event",
    timestamp: Date.now(),
    instance_id: "ins_test",
    data: {
      id: "csi_test",
      object: "commerce_subscription_item",
      status: type.split(".")[1],
      plan: { id: "cplan_test", slug: planSlug, name: planSlug },
      payer: userId ? { id: "cpayer_test", user_id: userId, email: "a@example.com" } : { id: "cpayer_org", organization_id: "org_1" },
    },
    event_attributes: { http_request: { client_ip: "", user_agent: "" } },
  };
}

/** A request signed the way Clerk (Svix) signs it: HMAC-SHA256 over `id.timestamp.body`. */
function signed(payload: unknown, opts: { secret?: string; id?: string } = {}) {
  const body = JSON.stringify(payload);
  const id = opts.id ?? `msg_${++eventCount}`;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const key = Buffer.from((opts.secret ?? SECRET).replace(/^whsec_/, ""), "base64");
  const signature = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return new NextRequest(URL_, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
    },
    body,
  });
}

const pro = (status: string): Item => ({ status, plan: { slug: "pro" } });
const free = (status: string): Item => ({ status, plan: { slug: "free" } });

beforeEach(() => {
  vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", SECRET);
  state.accounts.clear();
  state.subscriptions.clear();
  state.subscriptionCalls.length = 0;
  state.failWrite = false;
  state.clerkError = null;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("signature", () => {
  test("a bad signature → 400, nothing read or written", async () => {
    state.accounts.set(USER, "free");
    state.subscriptions.set(USER, [pro("active")]);
    const res = await POST(signed(itemEvent("subscriptionItem.active", "pro"), { secret: `whsec_${randomBytes(24).toString("base64")}` }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_input");
    expect(state.accounts.get(USER)).toBe("free");
    expect(state.subscriptionCalls).toEqual([]);
  });

  test("a body changed after signing → 400", async () => {
    const req = signed(itemEvent("subscriptionItem.active", "pro"));
    const tampered = new NextRequest(req, { body: JSON.stringify(itemEvent("subscriptionItem.active", "pro", "user_attacker")) });
    expect((await POST(tampered)).status).toBe(400);
    expect(state.accounts.size).toBe(0);
  });

  test("missing signature headers → 400", async () => {
    const res = await POST(new NextRequest(URL_, { method: "POST", body: JSON.stringify(itemEvent("subscriptionItem.active", "pro")) }));
    expect(res.status).toBe(400);
    expect(state.accounts.size).toBe(0);
  });

  test("no signing secret set → 500 with a clear log, nothing written", async () => {
    vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", "");
    const res = await POST(signed(itemEvent("subscriptionItem.active", "pro")));
    expect(res.status).toBe(500);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("CLERK_WEBHOOK_SIGNING_SECRET is not set"));
    expect(state.accounts.size).toBe(0);
  });
});

describe("plan changes", () => {
  test("pro active → pro", async () => {
    state.accounts.set(USER, "free");
    state.subscriptions.set(USER, [free("ended"), pro("active")]);
    const res = await POST(signed(itemEvent("subscriptionItem.active", "pro")));
    expect(res.status).toBe(200);
    expect(state.accounts.get(USER)).toBe("pro");
    expect(state.subscriptionCalls).toEqual([USER]);
  });

  test("pro ended → free", async () => {
    state.accounts.set(USER, "pro");
    state.subscriptions.set(USER, [pro("ended"), free("active")]);
    expect((await POST(signed(itemEvent("subscriptionItem.ended", "pro")))).status).toBe(200);
    expect(state.accounts.get(USER)).toBe("free");
  });

  test("pro canceled → unchanged (Pro until the period ends)", async () => {
    state.accounts.set(USER, "pro");
    state.subscriptions.set(USER, [pro("canceled"), free("upcoming")]);
    expect((await POST(signed(itemEvent("subscriptionItem.canceled", "pro")))).status).toBe(200);
    expect(state.accounts.get(USER)).toBe("pro");
    expect(state.subscriptionCalls).toEqual([]);
  });

  test("a free-plan event → unchanged", async () => {
    state.accounts.set(USER, "pro");
    state.subscriptions.set(USER, [pro("active")]);
    for (const type of ["subscriptionItem.active", "subscriptionItem.ended"]) {
      expect((await POST(signed(itemEvent(type, "free")))).status).toBe(200);
    }
    expect(state.accounts.get(USER)).toBe("pro");
    expect(state.subscriptionCalls).toEqual([]);
  });

  test("other event types → 200, ignored", async () => {
    const res = await POST(signed({ type: "user.created", object: "event", data: { id: USER }, timestamp: Date.now() }));
    expect(res.status).toBe(200);
    expect(state.accounts.size).toBe(0);
  });

  test("an organization payer → ignored", async () => {
    expect((await POST(signed(itemEvent("subscriptionItem.active", "pro", null)))).status).toBe(200);
    expect(state.accounts.size).toBe(0);
    expect(state.subscriptionCalls).toEqual([]);
  });

  test("an unknown user → row created with the plan", async () => {
    state.subscriptions.set("user_new", [pro("active")]);
    expect((await POST(signed(itemEvent("subscriptionItem.active", "pro", "user_new")))).status).toBe(200);
    expect(state.accounts.get("user_new")).toBe("pro");
  });
});

describe("retries and ordering", () => {
  test("replaying the same event is harmless", async () => {
    state.subscriptions.set(USER, [pro("active")]);
    const payload = itemEvent("subscriptionItem.active", "pro");
    for (let i = 0; i < 3; i++) expect((await POST(signed(payload, { id: "msg_same" }))).status).toBe(200);
    expect(state.accounts.get(USER)).toBe("pro");
    expect(state.accounts.size).toBe(1);
  });

  test("a late `ended` for an old item can't downgrade a user who is Pro again", async () => {
    // Pro → ended → re-subscribed; the old item's `ended` event arrives last.
    state.accounts.set(USER, "pro");
    state.subscriptions.set(USER, [pro("ended"), pro("active")]);
    expect((await POST(signed(itemEvent("subscriptionItem.ended", "pro")))).status).toBe(200);
    expect(state.accounts.get(USER)).toBe("pro");
  });

  test("a late `active` after the plan ended can't upgrade the user again", async () => {
    state.accounts.set(USER, "free");
    state.subscriptions.set(USER, [pro("ended"), free("active")]);
    expect((await POST(signed(itemEvent("subscriptionItem.active", "pro")))).status).toBe(200);
    expect(state.accounts.get(USER)).toBe("free");
  });

  test.each([
    ["Clerk's API fails", () => state.subscriptions.delete(USER), "not found"],
    ["the database write fails", () => (state.failWrite = true), "Could not save the plan: down"],
  ])("%s → 500 so Clerk retries; the log has type, id, user and the cause", async (_name, breakIt, reason) => {
    state.accounts.set(USER, "free");
    state.subscriptions.set(USER, [pro("active")]);
    breakIt();
    const res = await POST(signed(itemEvent("subscriptionItem.active", "pro"), { id: "msg_fail" }));
    expect(res.status).toBe(500);
    expect(state.accounts.get(USER)).toBe("free");
    expect(console.error).toHaveBeenCalledWith(
      `clerk webhook: subscriptionItem.active msg_fail user ${USER} failed; Clerk will retry: ${reason}`,
    );
  });

  test("a failing Clerk call logs the cause's message and nothing from the payload", async () => {
    state.subscriptions.set(USER, [pro("active")]);
    state.clerkError = new Error("Clerk API unavailable");
    const payload = itemEvent("subscriptionItem.active", "pro");
    expect((await POST(signed(payload, { id: "msg_cause" }))).status).toBe(500);

    const logged = [console.error, console.warn, console.info]
      .flatMap((fn) => vi.mocked(fn).mock.calls.flat())
      .map(String)
      .join("\n");
    expect(logged).toContain("Clerk API unavailable");
    // Nothing from the payload except the type and the payer's user ID.
    for (const value of [payload.data.payer.email, payload.data.payer.id, payload.data.id, payload.data.plan.id, payload.instance_id]) {
      expect(logged).not.toContain(value);
    }
    expect(logged).not.toContain(JSON.stringify(payload.data));
  });

  test("a cause that isn't an Error is logged as text", async () => {
    state.subscriptions.set(USER, [pro("active")]);
    state.clerkError = "rate limited";
    expect((await POST(signed(itemEvent("subscriptionItem.active", "pro"), { id: "msg_text" }))).status).toBe(500);
    expect(console.error).toHaveBeenCalledWith(
      `clerk webhook: subscriptionItem.active msg_text user ${USER} failed; Clerk will retry: rate limited`,
    );
  });
});
