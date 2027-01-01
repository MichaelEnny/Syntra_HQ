import { APP_NAME } from "@repo/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ThemePreference } from "../../lib/theme/preference";
import { MobileMenu } from "./MobileMenu";
import { NavLinks } from "./NavLinks";
import { ThemeProvider } from "./ThemeProvider";
import { ThemeSwitch } from "./ThemeSwitch";
import { ThemedUserButton } from "./ThemedUserButton";

/** The dashboard frame: the owner's theme, app name, navigation, theme switch, user button. */
export function DashboardShell({ theme, children }: { theme: ThemePreference; children: ReactNode }) {
  return (
    <ThemeProvider initial={theme} className="min-h-screen overflow-x-clip">
      <header className="sticky top-0 z-10 border-b border-line bg-glass backdrop-blur-glass">
        <div className="relative mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">
              {APP_NAME}
            </Link>
            <nav aria-label="Main" className="hidden md:block">
              <NavLinks />
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <ThemeSwitch compact className="hidden md:flex" />
            <ThemedUserButton />
            <MobileMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</main>
    </ThemeProvider>
  );
}
