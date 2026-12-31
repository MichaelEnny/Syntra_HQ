import { UserButton } from "@clerk/nextjs";
import { APP_NAME } from "@repo/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { MobileMenu } from "./MobileMenu";
import { NavLinks } from "./NavLinks";

/** The dashboard frame: light theme, app name, navigation, user button. */
export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <div data-theme="light" className="min-h-screen overflow-x-clip">
      <header className="sticky top-0 z-10 border-b border-line bg-glass backdrop-blur-glass">
        <div className="relative mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="text-lg font-semibold tracking-tight">
              {APP_NAME}
            </Link>
            <nav aria-label="Main" className="hidden md:block">
              <NavLinks />
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <UserButton />
            <MobileMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
