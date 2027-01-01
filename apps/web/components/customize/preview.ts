import type { CSSProperties } from "react";
import type { WidgetAnimation, WidgetConfig, WidgetPosition } from "@repo/shared";
// The real widget's own contrast rule, read from the loader (not edited here), so the
// preview's label color matches the button on the owner's site.
import { textColorFor } from "../../../widget/src/styles";

export { textColorFor };

export interface Placement {
  vertical: "top" | "bottom";
  horizontal: "left" | "right";
}

export function placementOf(position: WidgetPosition): Placement {
  const [vertical, horizontal] = position.split("-") as [Placement["vertical"], Placement["horizontal"]];
  return { vertical, horizontal };
}

/** The launcher, with the same values as `.button` in apps/widget/src/styles.ts. */
export function launcherStyle(config: Pick<WidgetConfig, "buttonColor">): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    maxWidth: "100%",
    padding: "0 18px",
    border: 0,
    borderRadius: 999,
    background: config.buttonColor,
    color: textColorFor(config.buttonColor),
    font: '600 15px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    boxShadow: "0 8px 24px rgb(0 0 0 / 0.2)",
  };
}

/**
 * The panel's closed state for each animation, as in `.panel.slide` / `.panel.scale`
 * (apps/widget/src/styles.ts). Open is always opacity 1 and no transform.
 */
export function panelMotion(animation: WidgetAnimation, placement: Placement, open: boolean): CSSProperties {
  const transition = "opacity 180ms ease, transform 180ms ease";
  if (open) return { opacity: 1, transform: "none", transition };
  const closed: CSSProperties = { opacity: 0, transition };
  if (animation === "slide") closed.transform = `translateY(${placement.vertical === "bottom" ? "16px" : "-16px"})`;
  if (animation === "scale") {
    closed.transform = "scale(0.92)";
    closed.transformOrigin = `${placement.vertical} ${placement.horizontal}`;
  }
  return closed;
}

/** "bottom-right" → "Bottom right" */
export const positionLabel = (position: WidgetPosition) =>
  position.charAt(0).toUpperCase() + position.slice(1).replace("-", " ");

/** "fade" → "Fade" */
export const animationLabel = (animation: WidgetAnimation) =>
  animation.charAt(0).toUpperCase() + animation.slice(1);

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHexColor = (value: string) => HEX.test(value);
