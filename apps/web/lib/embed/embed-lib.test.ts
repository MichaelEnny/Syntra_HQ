import { describe, expect, test, vi } from "vitest";
import { FRAME_HEADER_RULES } from "./frameHeaders";
import { MOCK_REPLY, MOCK_REPLY_DELAY_MS, getReply } from "./mockReply";

describe("getReply", () => {
  test("waits, then returns the mock reply", async () => {
    const wait = vi.fn(async () => {});
    expect(await getReply("hi", wait)).toBe(MOCK_REPLY);
    expect(wait).toHaveBeenCalledWith(MOCK_REPLY_DELAY_MS);
  });
});

describe("frame headers", () => {
  const cspFor = (path: string) => {
    const matches = (source: string) =>
      source === "/:path*" || source === path || (source === "/embed/:path*" && path.startsWith("/embed/"));
    // Next applies the last matching rule for a header key.
    return FRAME_HEADER_RULES.filter((r) => matches(r.source)).at(-1)?.headers[0]?.value;
  };

  test("/embed may be framed by any site", () => {
    expect(cspFor("/embed")).toBe("frame-ancestors *");
  });

  test.each(["/", "/dashboard", "/sign-in"])("%s may only be framed by itself", (path) => {
    expect(cspFor(path)).toBe("frame-ancestors 'self'");
  });
});
