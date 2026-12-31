import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { DashboardShell } from "../../components/dashboard/DashboardShell";
import { ClerkShell } from "../../lib/auth/ClerkShell";
import { THEME_COOKIE, parseThemePreference } from "../../lib/theme/preference";

// Clerk and Supabase need their keys at request time, not at build time.
export const dynamic = "force-dynamic";

/**
 * Each dashboard page calls `getCurrentAccount()`, which creates the account row on the
 * first visit. It runs in the pages, not here, so a failure reaches `error.tsx`, which
 * renders inside this layout.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // The theme comes from the cookie on the server, so the first paint is already right.
  const theme = parseThemePreference((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <ClerkShell>
      <DashboardShell theme={theme}>{children}</DashboardShell>
    </ClerkShell>
  );
}
