import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mockFetch, URL_VALUE } from "./test-helpers";

// `server-only` throws outside a React Server Components build. Next.js checks it
// at build time; here it only needs to load.
vi.mock("server-only", () => ({}));

const { createServiceClient } = await import("./service");

const SECRET = "sb_secret_test_value";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_VALUE);
  vi.stubEnv("SUPABASE_SECRET_KEY", SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("createServiceClient", () => {
  test("sends the secret key", async () => {
    const { request } = mockFetch();

    await createServiceClient().rpc("consume_message", {
      p_project_id: "00000000-0000-4000-8000-000000000001",
      p_message_limit: 100,
    });

    const { url, headers } = request();
    expect(url).toBe(`${URL_VALUE}/rest/v1/rpc/consume_message`);
    expect(headers.get("apikey")).toBe(SECRET);
  });

  test.each(["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SECRET_KEY"])(
    "a missing %s gives an error with its name and no value",
    (name) => {
      vi.stubEnv(name, "");
      let error: unknown;
      try {
        createServiceClient();
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(Error);
      const message = (error as Error).message;
      expect(message).toBe(`Missing environment variable ${name}.`);
      expect(message).not.toContain(SECRET);
      expect(message).not.toContain(URL_VALUE);
    },
  );

  test("reads the variables when the client is created, not when the file loads", () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(() => createServiceClient()).toThrow("SUPABASE_SECRET_KEY");
    vi.stubEnv("SUPABASE_SECRET_KEY", SECRET);
    expect(() => createServiceClient()).not.toThrow();
  });
});
