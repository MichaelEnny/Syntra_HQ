import { APP_NAME } from "@repo/shared";
import Link from "next/link";
import { Button } from "../ui/Button";

export function Header() {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-glass backdrop-blur-glass">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">
          {APP_NAME}
        </Link>
        <nav aria-label="Account" className="flex items-center gap-2">
          <Button href="/sign-in" variant="ghost">
            Sign in
          </Button>
          <Button href="/sign-up">Start free</Button>
        </nav>
      </div>
    </header>
  );
}
