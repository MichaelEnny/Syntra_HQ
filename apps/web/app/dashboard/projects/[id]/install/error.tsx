"use client";

import { Button } from "../../../../../components/ui/Button";
import { ErrorState } from "../../../../../components/ui/ErrorState";

/** The project or the account couldn't be read. The message never includes details. */
export default function InstallError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <ErrorState
        headingLevel={1}
        title="We couldn’t load the install tag"
        description="Try again in a moment."
        action={<Button onClick={reset}>Try again</Button>}
      />
    </div>
  );
}
