import { APP_NAME } from "@repo/shared";
import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-line px-4 py-10 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-semibold text-fg">{APP_NAME}</span> · AI support chat for any website
        </p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-4">
          <Link href="#pricing" className="inline-flex min-h-11 items-center hover:text-fg">
            Pricing
          </Link>
          <Link href="/sign-in" className="inline-flex min-h-11 items-center hover:text-fg">
            Sign in
          </Link>
          <Link href="/sign-up" className="inline-flex min-h-11 items-center hover:text-fg">
            Start free
          </Link>
        </nav>
      </div>
    </footer>
  );
}
