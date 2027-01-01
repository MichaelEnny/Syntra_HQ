import { DEFAULT_WIDGET_CONFIG, WIDGET_ANIMATIONS, WIDGET_POSITIONS, type WidgetConfig } from "@repo/shared";
import type { CSSProperties } from "react";
import { describe, expect, test } from "vitest";
import { widgetCss } from "../../../widget/src/styles";
import { launcherStyle, panelMotion, placementOf } from "./preview";

/**
 * The Customize preview draws the launcher and the panel motion by hand. These tests read the
 * real widget's CSS (`widgetCss` in apps/widget/src/styles.ts) and check the preview uses the
 * same values, so the two can't drift apart.
 */

/** The declarations of the first rule with exactly this selector (outside @media, which comes later). */
function declarations(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`no rule for ${selector}`);
  const out: Record<string, string> = {};
  for (const part of match[1]!.split(";")) {
    const i = part.indexOf(":");
    if (i === -1) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim().replace(/\s+/g, " ");
  }
  return out;
}

/** React style → CSS declarations: kebab-case names, numbers in px (0 stays 0). */
function toCss(style: CSSProperties): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined) continue;
    const name = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
    out[name] = typeof value === "number" ? (value === 0 ? "0" : `${value}px`) : String(value);
  }
  return out;
}

/** The transition parts for opacity and transform (the widget also delays visibility). */
const motionParts = (transition: string) =>
  transition
    .split(",")
    .map((p) => p.trim())
    .filter((p) => /^(opacity|transform)\b/.test(p));

const config = (over: Partial<WidgetConfig> = {}): WidgetConfig => ({ ...DEFAULT_WIDGET_CONFIG, ...over });

// What the preview adds for its own layout, and what the widget sets for fixed placement on a page.
const PREVIEW_ONLY = ["max-width"];
const WIDGET_ONLY = ["position", "top", "bottom", "left", "right", "z-index", "cursor"];

describe("launcher parity", () => {
  test.each(["#000000", "#ffffff", "#ff00aa", "#1f6feb"])("button %s: same sizes, radius, colors, font and shadow", (buttonColor) => {
    const widget = declarations(widgetCss(config({ buttonColor })), ".button");
    const preview = toCss(launcherStyle({ buttonColor }));
    for (const key of PREVIEW_ONLY) delete preview[key];
    for (const key of WIDGET_ONLY) delete widget[key];
    expect(preview).toEqual(widget);
  });
});

describe("panel motion parity", () => {
  test.each(WIDGET_POSITIONS.flatMap((position) => WIDGET_ANIMATIONS.map((animation) => [position, animation] as const)))(
    "%s, %s: same closed and open states and timing",
    (position, animation) => {
      const css = widgetCss(config({ position, animation }));
      const placement = placementOf(position);
      const closed = panelMotion(animation, placement, false);
      const open = panelMotion(animation, placement, true);

      const base = declarations(css, ".panel");
      const openRule = declarations(css, ".panel.open");
      expect(motionParts(String(closed.transition))).toEqual(motionParts(base.transition!));
      expect(motionParts(String(open.transition))).toEqual(motionParts(openRule.transition!));

      expect(String(closed.opacity)).toBe(base.opacity);
      expect(String(open.opacity)).toBe(openRule.opacity);
      expect(open.transform).toBe(openRule.transform);

      const closedRule = animation === "fade" ? {} : declarations(css, `.panel.${animation}:not(.open)`);
      expect(closed.transform).toBe(closedRule.transform);
      expect(closed.transformOrigin).toBe(closedRule["transform-origin"]);
    },
  );
});
