"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

type CopyState = "idle" | "copied" | "manual";

/** How long "Copied" shows before the button resets. */
export const COPIED_MS = 2000;

/**
 * The install tag with a Copy button. The tag renders as text, never HTML. If the
 * clipboard API is missing or blocked, the tag is selected in a plain-text box so
 * the owner can copy it by hand.
 */
export function CopySnippet({ snippet }: { snippet: string }) {
  const [state, setState] = useState<CopyState>("idle");
  const manualRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (state === "copied") {
      const timer = setTimeout(() => setState("idle"), COPIED_MS);
      return () => clearTimeout(timer);
    }
    if (state === "manual") manualRef.current?.select();
  }, [state]);

  async function copy() {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard API");
      await navigator.clipboard.writeText(snippet);
      setState("copied");
    } catch {
      setState("manual");
    }
  }

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-0!">
      {/* Wraps, so the whole tag is visible on a phone too. */}
      <pre className="px-5 pt-5 text-sm break-all whitespace-pre-wrap">
        <code data-testid="install-snippet">{snippet}</code>
      </pre>
      <div className="flex flex-wrap items-center gap-3 px-5 pb-5">
        <Button onClick={copy} aria-describedby="copy-status">
          {state === "copied" ? "Copied" : "Copy"}
        </Button>
        <span id="copy-status" role="status" className="text-sm text-muted">
          {state === "copied" ? "The tag is on your clipboard." : ""}
          {state === "manual" ? "Copying isn’t allowed here. Press Ctrl+C (⌘C on Mac) to copy the selected tag." : ""}
        </span>
      </div>
      {state === "manual" && (
        <div className="px-5 pb-5">
          <label htmlFor="install-snippet-manual" className="sr-only">
            Install tag
          </label>
          <textarea
            id="install-snippet-manual"
            ref={manualRef}
            readOnly
            value={snippet}
            rows={3}
            className="w-full resize-none rounded-control border border-field bg-transparent p-3 font-mono text-sm"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
    </Card>
  );
}
