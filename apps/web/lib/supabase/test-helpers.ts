import { vi } from "vitest";

/** Test only. Replaces fetch so no request leaves the machine, and records each call. */
export function mockFetch() {
  // Copied when each call happens: supabase-js may reuse one headers object.
  const calls: { url: string; headers: Headers }[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    return Response.json([], { status: 200 });
  });
  vi.stubGlobal("fetch", fetch);

  /** The URL and headers of call `n`. */
  const request = (n = 0) => calls[n]!;
  return { fetch, request };
}

export const URL_VALUE = "https://dev-project.supabase.co";
