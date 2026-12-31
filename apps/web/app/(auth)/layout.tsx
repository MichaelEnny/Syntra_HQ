import type { ReactNode } from "react";
import { ClerkShell } from "../../lib/auth/ClerkShell";

// Clerk needs its keys at request time, not at build time.
export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <ClerkShell>
      <main className="flex min-h-screen items-center justify-center px-4 py-10">{children}</main>
    </ClerkShell>
  );
}
