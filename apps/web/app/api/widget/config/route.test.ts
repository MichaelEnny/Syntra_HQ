import { DEFAULT_WIDGET_CONFIG, type WidgetConfig } from "@repo/shared";
import { afterEach, describe, expect, test, vi } from "vitest";

/** What the fake database holds for the key being looked up. */
interface FakeResult {
  data: unknown;
  error: { message: string } | null;
}
const db = vi.hoisted(() => ({
  result: { data: null, error: null } as FakeResult,
  /** Set to make creating the client throw, as a missing variable does. */
  createError: null as Error | null,
  calls: [] as { table: string; columns: string; column: string; value: string }[],
}));

/** What the Arcjet check answers. */
const arcjet = vi.hoisted(() => ({
  result: { allowed: true } as { allowed: true } | { allowed: false; reason: "rate_limited" | "injection" },
  calls: [] as string[],
}));
vi.mock("../../../../lib/arcjet/protect", () => ({
  protectConfig: async (_request: Request, publicKey: string) => {
    arcjet.calls.push(publicKey);
    return arcjet.result;
  },
}));

// The service client, faked down to the one query the route makes.
vi.mock("../../../../lib/supabase/service", () => ({
  createServiceClient: () => {
    if (db.createError) throw db.createError;
    return {
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (column: string, value: string) => ({
          maybeSingle: async () => {
            db.calls.push({ table, columns, column, value });
            return db.result;
          },
        }),
      }),
    }),
    };
  },
}));

const { GET, OPTIONS } = await import("./route");

const KEY = "pk_test_Abc123-_";

/** A stored row with every value changed from the defaults. */
const CUSTOM_ROW = {
  button_color: "#ff0066",
  position: "top-left",
  label: "Ask us",
  animation: "slide",
  header_text: "Hi there",
  show_badge: false,
};
const CUSTOM_CONFIG: WidgetConfig = {
  buttonColor: "#ff0066",
  position: "top-left",
  label: "Ask us",
  animation: "slide",
  headerText: "Hi there",
  showBadge: false,
};

function stored(plan: string, row = CUSTOM_ROW) {
  db.result = { data: { accounts: { plan }, widget_configs: row }, error: null };
}

const get = (query: string, origin = "https://customer.example") =>
  GET(new Request(`https://app.example/api/widget/config${query}`, { headers: { Origin: origin } }));

afterEach(() => {
  db.result = { data: null, error: null };
  db.createError = null;
  db.calls = [];
  arcjet.result = { allowed: true };
  arcjet.calls = [];
  vi.restoreAllMocks();
});

describe("GET /api/widget/config", () => {
  test("a valid key gets 200 with the plan-applied config", async () => {
    stored("pro");
    const res = await get(`?key=${KEY}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ config: CUSTOM_CONFIG });
    expect(db.calls).toEqual([
      expect.objectContaining({ table: "projects", column: "public_key", value: KEY }),
    ]);
  });

  test("Free gets the defaults and the badge, whatever is stored", async () => {
    stored("free");
    const res = await get(`?key=${KEY}`);
    expect(await res.json()).toEqual({ config: { ...DEFAULT_WIDGET_CONFIG, showBadge: true } });
  });

  test("Pro gets the stored values, badge included", async () => {
    stored("pro", { ...CUSTOM_ROW, show_badge: true });
    const res = await get(`?key=${KEY}`);
    expect(await res.json()).toEqual({ config: { ...CUSTOM_CONFIG, showBadge: true } });
  });

  test("an unknown plan value is treated as Free", async () => {
    stored("enterprise");
    const res = await get(`?key=${KEY}`);
    expect(await res.json()).toEqual({ config: { ...DEFAULT_WIDGET_CONFIG, showBadge: true } });
  });

  test("an unknown key gets 404", async () => {
    const res = await get(`?key=${KEY}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: { code: "not_found", message: expect.any(String) },
    });
  });

  test.each([
    ["no key", ""],
    ["an empty key", "?key="],
    ["no pk_ prefix", "?key=abc123"],
    ["characters outside the key alphabet", "?key=pk_abc%20def"],
    ["a key over the length limit", `?key=pk_${"a".repeat(100)}`],
  ])("%s gets 400 and never reaches the database", async (_name, query) => {
    const res = await get(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "invalid_input", message: expect.any(String) },
    });
    expect(db.calls).toEqual([]);
  });

  test("a database error gets 500 without the error's text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.result = { data: null, error: { message: "relation secret_table does not exist" } };
    const res = await get(`?key=${KEY}`);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
  });

  test("a client that can't be created gets a JSON 500 with CORS, and the cause stays in the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.createError = new Error("Missing environment variable SOME_VARIABLE.");
    const res = await get(`?key=${KEY}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await res.json();
    expect(body).toEqual({ error: { code: "internal_error", message: expect.any(String) } });
    expect(JSON.stringify(body)).not.toContain("SOME_VARIABLE");
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("SOME_VARIABLE"));
  });

  test("returns only the config: no project id, owner or usage", async () => {
    // Even if the database returned more, only the config's fields come out.
    db.result = {
      data: {
        id: "00000000-0000-4000-8000-000000000001",
        owner_id: "user_owner",
        messages_used: 42,
        accounts: { plan: "pro", clerk_user_id: "user_owner" },
        widget_configs: { ...CUSTOM_ROW, project_id: "00000000-0000-4000-8000-000000000001" },
      },
      error: null,
    };
    const body = (await (await get(`?key=${KEY}`)).json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["config"]);
    expect(Object.keys(body.config as object).sort()).toEqual(
      Object.keys(DEFAULT_WIDGET_CONFIG).sort(),
    );
    const text = JSON.stringify(body);
    for (const leak of ["user_owner", "00000000-0000-4000-8000-000000000001", "42"]) {
      expect(text).not.toContain(leak);
    }
    // And it never asks for those columns.
    expect(db.calls[0]!.columns).not.toMatch(/\b(id|owner_id|messages_used|period_start|public_key)\b/);
  });

  test("any origin may read it, without credentials, cached for 60 seconds", async () => {
    stored("pro");
    const res = await get(`?key=${KEY}`, "https://somewhere-else.example");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
  });

  test("errors carry the CORS headers too, so the loader can read them, and are not cached", async () => {
    for (const res of [await get("?key=bad"), await get(`?key=${KEY}`)]) {
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
});

describe("Arcjet rate limit on GET /api/widget/config", () => {
  test("checks the limit for the requested key before the lookup", async () => {
    stored("free");
    const res = await get(`?key=${KEY}`);
    expect(res.status).toBe(200);
    expect(arcjet.calls).toEqual([KEY]);
  });

  test("over the limit: 429 rate_limited, with CORS and no lookup", async () => {
    stored("pro");
    arcjet.result = { allowed: false, reason: "rate_limited" };
    const res = await get(`?key=${KEY}`);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: { code: "rate_limited", message: expect.any(String) } });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(db.calls).toEqual([]);
  });

  test("a malformed key gets 400 without spending a rate-limit check", async () => {
    const res = await get("?key=nope");
    expect(res.status).toBe(400);
    expect(arcjet.calls).toEqual([]);
  });
});

describe("OPTIONS /api/widget/config", () => {
  test("answers a preflight with 204, GET only", async () => {
    const res = OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toBe("GET, OPTIONS");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    expect(await res.text()).toBe("");
  });
});
