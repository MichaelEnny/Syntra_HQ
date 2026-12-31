"use client";

import { useSyncExternalStore } from "react";
import { formatWhen } from "./format";

const noop = () => () => {};

/**
 * A time in the owner's own time zone. The server doesn't know it, so the first
 * render (server and hydration) shows UTC, and the browser then switches to local.
 */
export function LocalTime({ iso, className }: { iso: string; className?: string }) {
  const inBrowser = useSyncExternalStore(noop, () => true, () => false);
  return (
    <time dateTime={iso} className={className}>
      {inBrowser ? formatWhen(iso) : `${formatWhen(iso, "UTC")} UTC`}
    </time>
  );
}
