"use client";

import { Button } from "../../components/ui/Button";
import { ErrorState } from "../../components/ui/ErrorState";

/** The panel's error state when the config lookup fails. No details are shown. */
export default function EmbedError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div data-theme="light" className="flex h-dvh items-center justify-center p-6">
      <ErrorState
        title="Chat couldn’t load"
        description="Try again in a moment."
        action={<Button onClick={reset}>Try again</Button>}
      />
    </div>
  );
}
