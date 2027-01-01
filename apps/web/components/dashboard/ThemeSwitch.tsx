"use client";

import { useId } from "react";
import { THEME_PREFERENCES, type ThemePreference } from "../../lib/theme/preference";
import { cn } from "../ui/cn";
import { useTheme } from "./ThemeProvider";

const LABELS: Record<ThemePreference, string> = { light: "Light", dark: "Dark", system: "System" };

function Icon({ name }: { name: ThemePreference }) {
  const common = { "aria-hidden": true, viewBox: "0 0 20 20", className: "size-4", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round" as const };
  if (name === "light")
    return (
      <svg {...common}>
        <circle cx="10" cy="10" r="3.25" />
        <path d="M10 2.5v1.75M10 15.75v1.75M2.5 10h1.75M15.75 10h1.75M4.7 4.7l1.24 1.24M14.06 14.06l1.24 1.24M4.7 15.3l1.24-1.24M14.06 5.94l1.24-1.24" />
      </svg>
    );
  if (name === "dark")
    return (
      <svg {...common}>
        <path d="M16 12.5A6.5 6.5 0 0 1 7.5 4a6.5 6.5 0 1 0 8.5 8.5Z" strokeLinejoin="round" />
      </svg>
    );
  return (
    <svg {...common}>
      <rect x="3" y="4" width="14" height="9.5" rx="1.5" />
      <path d="M7.5 16.5h5M10 13.5v3" />
    </svg>
  );
}

/**
 * Light / Dark / System, as a radio group: Tab reaches it, arrow keys change it, and
 * screen readers announce "Theme". `compact` shows icons only (the desktop header);
 * otherwise icons and words (the mobile menu).
 */
export function ThemeSwitch({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { preference, setPreference } = useTheme();
  const name = useId();

  return (
    <fieldset className={cn("flex min-w-0 rounded-control border border-line p-0.5", className)}>
      <legend className="sr-only">Theme</legend>
      {THEME_PREFERENCES.map((option) => {
        const checked = preference === option;
        return (
          <label
            key={option}
            title={compact ? LABELS[option] : undefined}
            className={cn(
              "relative flex min-h-11 min-w-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-sm font-medium transition",
              "has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-fg",
              checked ? "bg-fg text-bg" : "text-muted hover:bg-hover hover:text-fg",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={checked}
              onChange={() => setPreference(option)}
              className="sr-only"
            />
            <Icon name={option} />
            <span className={compact ? "sr-only" : undefined}>{LABELS[option]}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
