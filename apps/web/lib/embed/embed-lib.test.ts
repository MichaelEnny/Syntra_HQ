import { describe, expect, test } from "vitest";
import { FRAME_HEADER_RULES } from "./frameHeaders";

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
