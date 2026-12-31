/**
 * Which kind of route a path is. Pure, so the proxy's access rule is tested on its own.
 *
 * - `public`: anyone, signed in or not.
 * - `auth`: the sign-in and sign-up pages. Public, but a signed-in user goes to the dashboard.
 * - `dashboard`: owner pages. Signed out → redirect to sign-in.
 * - `owner-api`: owner API routes. Signed out → 401. Any `/api` path not listed as public is
 *   an owner route, so a new API route is protected until someone makes it public on purpose.
 */
export type RouteKind = "public" | "auth" | "dashboard" | "owner-api";

export const SIGN_IN_PATH = "/sign-in";
export const SIGN_UP_PATH = "/sign-up";
export const DASHBOARD_PATH = "/dashboard";

/** The path itself or anything under it, matched by whole segments. */
const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

const PUBLIC_API_PATHS = ["/api/clerk/webhook", "/api/posthog-config"];

export function routeKind(pathname: string): RouteKind {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (under(path, SIGN_IN_PATH) || under(path, SIGN_UP_PATH)) return "auth";
  if (under(path, DASHBOARD_PATH)) return "dashboard";
  if (under(path, "/api")) {
    if (under(path, "/api/widget") || PUBLIC_API_PATHS.includes(path)) return "public";
    return "owner-api";
  }
  return "public";
}
