import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { mockFetch, URL_VALUE } from "./test-helpers";

const { getToken } = vi.hoisted(() => ({ getToken: vi.fn<() => Promise<string | null>>() }));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ getToken }) }));

const { createOwnerClient } = await import("./owner");

const PUBLISHABLE = "sb_publishable_test_value";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_VALUE);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", PUBLISHABLE);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  getToken.mockReset();
});

describe("createOwnerClient", () => {
  test("sends the publishable key and the owner's Clerk session token", async () => {
    getToken.mockResolvedValue("clerk.session.token");
    const { request } = mockFetch();

    await createOwnerClient().from("projects").select("id");

    const { url, headers } = request();
    expect(url).toBe(`${URL_VALUE}/rest/v1/projects?select=id`);
    expect(headers.get("apikey")).toBe(PUBLISHABLE);
    expect(headers.get("authorization")).toBe("Bearer clerk.session.token");
  });

  test("asks Clerk for the token on every request, so it is never stale", async () => {
    let issued = 0;
    getToken.mockImplementation(async () => `token-${++issued}`);
    const { request } = mockFetch();
    const client = createOwnerClient();

    await client.from("projects").select("id");
    const first = request(0).headers.get("authorization");
    await client.from("projects").select("id");
    const second = request(1).headers.get("authorization");

    expect(first).toMatch(/^Bearer token-\d+$/);
    expect(second).toMatch(/^Bearer token-\d+$/);
    expect(second).not.toBe(first);
  });

  test("with no session, sends no owner token", async () => {
    getToken.mockResolvedValue(null);
    const { request } = mockFetch();

    await createOwnerClient().from("projects").select("id");

    // supabase-js falls back to the publishable key, which Postgres runs as anon.
    expect(request().headers.get("authorization")).toBe(`Bearer ${PUBLISHABLE}`);
  });

  test("uses a given token source instead of the request's session", async () => {
    const { request } = mockFetch();

    await createOwnerClient(async () => "script.token").from("projects").select("id");

    expect(request().headers.get("authorization")).toBe("Bearer script.token");
    expect(getToken).not.toHaveBeenCalled();
  });

  test.each(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"])(
    "a missing %s gives an error with its name and no value",
    (name) => {
      vi.stubEnv(name, "");
      let error: unknown;
      try {
        createOwnerClient();
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(Error);
      const message = (error as Error).message;
      expect(message).toBe(`Missing environment variable ${name}.`);
      expect(message).not.toContain(URL_VALUE);
      expect(message).not.toContain(PUBLISHABLE);
    },
  );

  test("reads the variables when the client is created, not when the file loads", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    // The module is already loaded above; creating a client is what fails.
    expect(() => createOwnerClient()).toThrow("NEXT_PUBLIC_SUPABASE_URL");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_VALUE);
    expect(() => createOwnerClient()).not.toThrow();
  });
});
