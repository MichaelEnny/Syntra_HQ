"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { LoadingState } from "../ui/LoadingState";

export const UPGRADE_POLL_MS = 2_000;
export const UPGRADE_POLL_TRIES = 15;

/**
 * Shown after checkout while `accounts.plan` is still Free: the webhook may not have written
 * Pro yet. Re-reads the server data every 2 seconds, for 30 seconds at most. The plan always
 * comes from the server; once it is Pro the page stops rendering this.
 */
export function UpgradeWatcher({ plansHref }: { plansHref: string }) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const done = tries >= UPGRADE_POLL_TRIES;

  useEffect(() => {
    if (done) return;
    const timer = setTimeout(() => {
      router.refresh();
      setTries((n) => n + 1);
    }, UPGRADE_POLL_MS);
    return () => clearTimeout(timer);
  }, [done, router, tries]);

  if (!done) return <LoadingState label="Confirming your upgrade…" />;
  return (
    <Card role="status" className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted">
        We haven&apos;t seen your upgrade yet. It can take a minute to arrive. If you paid, Pro will show here shortly.
      </p>
      <Button variant="secondary" href={plansHref}>
        Check again
      </Button>
    </Card>
  );
}
