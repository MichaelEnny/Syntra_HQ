import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { describe, expect, test } from "vitest";
import nextConfig from "../../next.config";
import { SECURITY_HEADER_RULES } from "./headers";

/**
 * The headers Next sends for `path`, with Next's own path matcher: every matching rule
 * applies, and the last rule wins for a repeated key.
 */
function headersFor(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rule of SECURITY_HEADER_RULES) {
    if (!getPathMatch(rule.source, { removeUnnamedParams: true })(path)) continue;
    for (const { key, value } of rule.headers) out[key.toLowerCase()] = value;
  }
  return out;
}

const BASE = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

describe("security headers", () => {
  test("next.config.ts sends exactly these rules", async () => {
    expect(await nextConfig.headers!()).toEqual(SECURITY_HEADER_RULES);
  });

  test.each(["/", "/dashboard", "/dashboard/billing", "/api/projects", "/api/widget/config", "/sign-in", "/embedded"])(
    "%s: every header, framing only by itself",
    (path) => {
      expect(headersFor(path)).toEqual({
        ...BASE,
        "x-frame-options": "SAMEORIGIN",
        "content-security-policy": "frame-ancestors 'self'",
      });
    },
  );

  test.each(["/embed", "/embed/panel"])("%s: framed by any site, no X-Frame-Options", (path) => {
    expect(headersFor(path)).toEqual({ ...BASE, "content-security-policy": "frame-ancestors *" });
  });

  test("no rule sends CORS headers: only the widget routes do that, themselves", () => {
    const keys = SECURITY_HEADER_RULES.flatMap((r) => r.headers.map((h) => h.key.toLowerCase()));
    expect(keys.filter((k) => k.startsWith("access-control-"))).toEqual([]);
  });

  test("no full script CSP yet: the only CSP directive is frame-ancestors", () => {
    const csp = SECURITY_HEADER_RULES.flatMap((r) => r.headers).filter((h) => h.key === "Content-Security-Policy");
    for (const h of csp) expect(h.value).toMatch(/^frame-ancestors [^;]+$/);
  });
});
