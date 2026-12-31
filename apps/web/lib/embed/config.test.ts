import { DEFAULT_WIDGET_CONFIG, applyPlanToConfig, type WidgetConfig } from "@repo/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { WidgetConfigLookup } from "../widget/config";

const fake = vi.hoisted(() => ({
  lookup: async (): Promise<WidgetConfigLookup> => ({ status: "not_found" }),
  calls: [] as { client: unknown; key: string }[],
  createError: null as Error | null,
}));
const SERVICE_CLIENT = { service: true };

vi.mock("server-only", () => ({}));
vi.mock("../supabase/service", () => ({
  createServiceClient: () => {
    if (fake.createError) throw fake.createError;
    return SERVICE_CLIENT;
  },
}));
vi.mock("../widget/config", () => ({
  findWidgetConfig: async (client: unknown, key: string) => {
    fake.calls.push({ client, key });
    return fake.lookup();
  },
}));

const { getEmbedConfig, EmbedConfigError } = await import("./config");

const KEY = `pk_${"a".repeat(43)}`;
/** What the lookup returns: already plan-applied, so the panel uses it as it is. */
const PRO_CONFIG: WidgetConfig = applyPlanToConfig("pro", {
  ...DEFAULT_WIDGET_CONFIG,
  headerText: "Ask the bakery",
  showBadge: false,
});
const FREE_CONFIG: WidgetConfig = applyPlanToConfig("free", DEFAULT_WIDGET_CONFIG);

let logged: unknown[][];
beforeEach(() => {
  fake.calls = [];
  fake.createError = null;
  logged = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void logged.push(args));
});
afterEach(() => vi.restoreAllMocks());

describe("getEmbedConfig", () => {
  test("ok: returns the lookup's plan-applied config unchanged", async () => {
    fake.lookup = async () => ({ status: "ok", config: PRO_CONFIG });
    const config = await getEmbedConfig(KEY);
    expect(config).toEqual(PRO_CONFIG);
    expect(config?.headerText).toBe("Ask the bakery");
    expect(config?.showBadge).toBe(false);
    expect(fake.calls).toEqual([{ client: SERVICE_CLIENT, key: KEY }]);
  });

  test("ok: a Free project keeps the badge", async () => {
    fake.lookup = async () => ({ status: "ok", config: FREE_CONFIG });
    expect((await getEmbedConfig(KEY))?.showBadge).toBe(true);
  });

  test("not_found: null, so the page shows the quiet message", async () => {
    fake.lookup = async () => ({ status: "not_found" });
    expect(await getEmbedConfig(KEY)).toBeNull();
    expect(logged).toEqual([]);
  });

  test("error: logs the cause on the server and throws an error without it", async () => {
    fake.lookup = async () => ({ status: "error", message: "connection refused at db.internal:5432" });
    const thrown = await getEmbedConfig(KEY).catch((e: unknown) => e);
    expect(thrown).toBeInstanceOf(EmbedConfigError);
    expect((thrown as Error).message).not.toContain("db.internal");
    expect(logged.flat().join(" ")).toContain("connection refused at db.internal:5432");
  });

  test("error: a client that can't be created (missing variable) is the error state too", async () => {
    fake.createError = new Error("Missing SUPABASE_SECRET_KEY");
    await expect(getEmbedConfig(KEY)).rejects.toBeInstanceOf(EmbedConfigError);
    expect(logged.flat().join(" ")).toContain("Missing SUPABASE_SECRET_KEY");
  });

  test("error: a lookup that throws is the error state", async () => {
    fake.lookup = async () => {
      throw new Error("fetch failed");
    };
    await expect(getEmbedConfig(KEY)).rejects.toBeInstanceOf(EmbedConfigError);
  });

  test.each([undefined, "", "bad", "pk_", "pk_bad key", `pk_${"a".repeat(100)}`])(
    "malformed key %j: null, with no lookup",
    async (key) => {
      expect(await getEmbedConfig(key)).toBeNull();
      expect(fake.calls).toEqual([]);
    },
  );
});
