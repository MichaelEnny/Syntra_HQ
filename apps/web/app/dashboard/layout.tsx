import type { ReactNode } from "react";
import { ClerkShell } from "../../lib/auth/ClerkShell";

// Clerk needs its keys at request time, not at build time.
export const dynamic = "force-dynamic";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <ClerkShell>{children}</ClerkShell>;
}
