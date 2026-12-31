import { afterEach, describe, expect, test, vi } from "vitest";
import { call } from "./api";

const GENERIC = { ok: false, code: "internal_error", message: "Something went wrong. Try again." };
const read = async (res: Response) => (await res.json()) as unknown;

function answer(response: Response | Error) {
  vi.stubGlobal("fetch", vi.fn(async () => (response instanceof Error ? Promise.reject(response) : response)));
}
afterEach(() => vi.unstubAllGlobals());

describe("call", () => {
  test("a 2xx gives ok with the data", async () => {
    answer(new Response(JSON.stringify({ a: 1 }), { status: 200 }));
    expect(await call("/api/x", { method: "GET" }, read)).toEqual({ ok: true, data: { a: 1 } });
  });

  test("an error body gives its code and message", async () => {
    answer(new Response(JSON.stringify({ error: { code: "not_found", message: "No such project." } }), { status: 404 }));
    expect(await call("/api/x", { method: "GET" }, read)).toEqual({ ok: false, code: "not_found", message: "No such project." });
  });

  test("an empty 500 body falls back to the generic message", async () => {
    answer(new Response(null, { status: 500 }));
    expect(await call("/api/x", { method: "GET" }, read)).toEqual(GENERIC);
  });

  test.each([
    ["a non-JSON body", "<html>Bad gateway</html>"],
    ["JSON without an error", "{}"],
    ["JSON null", "null"],
  ])("%s falls back to the generic message", async (_name, body) => {
    answer(new Response(body, { status: 502 }));
    expect(await call("/api/x", { method: "GET" }, read)).toEqual(GENERIC);
  });

  test("a network failure gives network_error", async () => {
    answer(new TypeError("Failed to fetch"));
    expect(await call("/api/x", { method: "GET" }, read)).toMatchObject({ ok: false, code: "network_error" });
  });
});
