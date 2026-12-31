/**
 * Clickjacking rule (§9): only /embed may be framed by other sites.
 * Next applies the last matching rule for a header key, so the /embed rules win.
 */
export const FRAME_HEADER_RULES = [
  {
    source: "/:path*",
    headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
  },
  {
    source: "/embed",
    headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
  },
  {
    source: "/embed/:path*",
    headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
  },
];
