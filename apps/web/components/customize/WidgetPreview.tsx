"use client";

import { APP_NAME, type WidgetConfig } from "@repo/shared";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui/Button";
import { cn } from "../ui/cn";
import { launcherStyle, panelMotion, placementOf } from "./preview";

/**
 * The widget as a visitor sees it, drawn from the form's current values: the open panel
 * and the launcher, in the chosen corner. `config` is already plan-applied (Free always
 * shows the badge). Label and header text render as text, never HTML.
 */
export function WidgetPreview({ config }: { config: WidgetConfig }) {
  const placement = placementOf(config.position);
  const [open, setOpen] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  /** Closes the panel, then opens it with the chosen animation. */
  function replay() {
    if (timer.current) clearTimeout(timer.current);
    setOpen(false);
    timer.current = setTimeout(() => setOpen(true), 260);
  }

  const panel = (
    <div
      data-testid="preview-panel"
      data-theme="light"
      style={panelMotion(config.animation, placement, open)}
      className="flex w-full max-w-[320px] flex-col overflow-hidden rounded-card border border-line bg-bg text-fg shadow-glass"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p data-testid="preview-header" className="min-w-0 truncate font-semibold">
          {config.headerText}
        </p>
        <span aria-hidden="true" className="text-muted">
          ×
        </span>
      </div>
      <div className="flex flex-col gap-2 px-4 py-4 text-sm">
        <p className="self-end rounded-card bg-fg px-3 py-2 text-bg">Do you ship on weekends?</p>
        <p className="self-start rounded-card border border-line px-3 py-2">We ship on Tuesdays and Fridays.</p>
      </div>
      <div className="flex gap-2 border-t border-line p-3">
        <span className="min-h-9 flex-1 rounded-control border border-field px-3 py-2 text-sm text-muted">
          Type your question…
        </span>
        <span className="flex min-h-9 items-center rounded-control bg-fg px-3 text-sm text-bg">Send</span>
      </div>
      {config.showBadge && (
        <p data-testid="preview-badge" className="pb-2 text-center text-xs text-muted">
          Powered by {APP_NAME}
        </p>
      )}
    </div>
  );

  const launcher = (
    <span data-testid="preview-launcher" style={launcherStyle(config)}>
      <span className="min-w-0 truncate">{config.label}</span>
    </span>
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        role="img"
        aria-label={`Preview: a “${config.label}” button in the ${config.position.replace("-", " ")} corner, with the chat panel open`}
        className="rounded-card border border-line bg-hover p-3 sm:p-5"
      >
        <div
          data-testid="preview-stage"
          className={cn(
            "flex min-h-[460px] min-w-0 flex-col gap-3",
            placement.vertical === "bottom" ? "justify-end" : "justify-start",
            placement.horizontal === "right" ? "items-end" : "items-start",
          )}
        >
          {placement.vertical === "bottom" ? (
            <>
              {panel}
              {launcher}
            </>
          ) : (
            <>
              {launcher}
              {panel}
            </>
          )}
        </div>
      </div>
      <div>
        <Button variant="secondary" onClick={replay}>
          Play the opening animation
        </Button>
      </div>
    </div>
  );
}
