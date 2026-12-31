import { ClerkProvider } from "@clerk/nextjs";
import type { ReactNode } from "react";
import { DASHBOARD_PATH, SIGN_IN_PATH, SIGN_UP_PATH } from "./routes";

/**
 * Clerk's provider, for the layouts that need it. It is kept out of the root
 * layout so the landing page stays static and `next build` needs no Clerk keys.
 * Layouts that use it must render on request (`dynamic = "force-dynamic"`).
 */
export function ClerkShell({ children }: { children: ReactNode }) {
  return (
    <ClerkProvider
      dynamic
      signInUrl={SIGN_IN_PATH}
      signUpUrl={SIGN_UP_PATH}
      signInFallbackRedirectUrl={DASHBOARD_PATH}
      signUpFallbackRedirectUrl={DASHBOARD_PATH}
      afterSignOutUrl={SIGN_IN_PATH}
    >
      {children}
    </ClerkProvider>
  );
}
