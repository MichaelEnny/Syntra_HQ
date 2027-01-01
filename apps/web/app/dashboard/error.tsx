"use client";

import { Button } from "../../components/ui/Button";
import { ErrorState } from "../../components/ui/ErrorState";

/** Shown when the account can't be created or read. The message never includes details. */
export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <ErrorState
        headingLevel={1}
        title="We couldn’t load your dashboard"
        description="Try again in a moment."
        action={<Button onClick={reset}>Try again</Button>}
      />
    </div>
  );
}
