import { FRAME_HEADER_RULES } from "../embed/frameHeaders";

/**
 * Security headers for every response (`docs/project.md` §9), used by `next.config.ts`.
 *
 * - No full `script-src` CSP yet: Clerk, PostHog and the widget make that its own piece of
 *   work. The only CSP directive here is `frame-ancestors` (from `FRAME_HEADER_RULES`).
 * - No HSTS: Vercel already sends `Strict-Transport-Security` on its domains.
 */

/** Sent on every response, /embed included. */
export const BASE_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Nothing in the app uses these. `payment=()` leaves card entry in Clerk's checkout
  // working; only the browser Payment Request API (wallet buttons) is turned off.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
] as const;

/**
 * Every path except /embed and /embed/…: `/embedded` still gets the header. Next keeps the
 * last matching rule for a header key but can't remove one, so /embed is left out here
 * instead of overridden.
 */
export const NOT_EMBED_SOURCE = "/:path((?!embed(?:/|$)).*)";

/**
 * The old-browser twin of `frame-ancestors 'self'`. /embed gets none, so `frame-ancestors *`
 * alone decides there.
 */
export const X_FRAME_OPTIONS = { key: "X-Frame-Options", value: "SAMEORIGIN" } as const;

export const SECURITY_HEADER_RULES = [
  { source: "/:path*", headers: [...BASE_SECURITY_HEADERS] },
  { source: NOT_EMBED_SOURCE, headers: [X_FRAME_OPTIONS] },
  // The frame-ancestors rules come last and are unchanged: /embed's rule wins over /:path*.
  ...FRAME_HEADER_RULES,
];
