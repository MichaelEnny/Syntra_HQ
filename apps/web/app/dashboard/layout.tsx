import type { ReactNode } from "react";
import { DashboardShell } from "../../components/dashboard/DashboardShell";
import { ClerkShell } from "../../lib/auth/ClerkShell";

// Clerk and Supabase need their keys at request time, not at build time.
export const dynamic = "force-dynamic";

/**
 * Each dashboard page calls `getCurrentAccount()`, which creates the account row on the
 * first visit. It runs in the pages, not here, so a failure reaches `error.tsx`, which
 * renders inside this layout.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkShell>
      <DashboardShell>{children}</DashboardShell>
    </ClerkShell>
  );
}
