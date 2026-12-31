import { clerkMiddleware } from "@clerk/nextjs/server";
import { API_ERROR_STATUS } from "@repo/shared";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { DASHBOARD_PATH, SIGN_IN_PATH, routeKind } from "./lib/auth/routes";
import { UNAUTHORIZED_BODY } from "./lib/auth/unauthorized";

const clerk = clerkMiddleware(async (auth, req) => {
  const kind = routeKind(req.nextUrl.pathname);
  const { userId } = await auth();

  if (kind === "auth") {
    return userId ? NextResponse.redirect(new URL(DASHBOARD_PATH, req.url)) : undefined;
  }
  if (userId) return undefined;

  if (kind === "owner-api") {
    return NextResponse.json(UNAUTHORIZED_BODY, { status: API_ERROR_STATUS.unauthorized });
  }
  const signIn = new URL(SIGN_IN_PATH, req.url);
  signIn.searchParams.set("redirect_url", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(signIn);
});

/**
 * Public routes skip Clerk entirely, so they keep working where Clerk's keys
 * aren't set (production until Phase 6) and pay no auth cost.
 */
export default function proxy(req: NextRequest, event: NextFetchEvent) {
  if (routeKind(req.nextUrl.pathname) === "public") return NextResponse.next();
  return clerk(req, event);
}

export const config = {
  // Clerk's recommended matcher: skip Next internals and static files, always run for API routes.
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    "/__clerk/(.*)",
  ],
};
