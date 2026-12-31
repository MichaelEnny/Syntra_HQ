import { EMBED_MOBILE_BREAKPOINT_PX, type WidgetConfig } from "./shared";

/** Black or white text, whichever reads better on the button color. */
export function textColorFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

/** All styles live in the shadow root: nothing leaks into or out of the host page. */
export function widgetCss(config: WidgetConfig): string {
  const [vertical, horizontal] = config.position.split("-") as ["top" | "bottom", "left" | "right"];
  const gap = "20px";
  const panelOffset = "84px";
  const mobileMax = EMBED_MOBILE_BREAKPOINT_PX - 0.02;
  return `
:host { all: initial; }
.button {
  position: fixed; ${vertical}: ${gap}; ${horizontal}: ${gap}; z-index: 2147483646;
  display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 18px;
  border: 0; border-radius: 999px; cursor: pointer;
  background: ${config.buttonColor}; color: ${textColorFor(config.buttonColor)};
  font: 600 15px/1 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.2);
}
.button:focus-visible { outline: 2px solid ${config.buttonColor}; outline-offset: 3px; }
.badge {
  min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center;
  background: #ffffff; color: #09090b; font-size: 12px; box-shadow: 0 0 0 1px rgb(0 0 0 / 0.15);
}
.badge[hidden] { display: none; }
.panel {
  position: fixed; ${vertical}: ${panelOffset}; ${horizontal}: ${gap}; z-index: 2147483647;
  width: 380px; height: min(600px, calc(100vh - ${panelOffset} - ${gap}));
  max-width: calc(100vw - 2 * ${gap}); border: 0; border-radius: 16px; background: transparent;
  box-shadow: 0 16px 48px rgb(0 0 0 / 0.25); color-scheme: normal;
  opacity: 0; visibility: hidden; pointer-events: none;
  transition: opacity 180ms ease, transform 180ms ease, visibility 0s linear 180ms;
}
.panel.open { opacity: 1; visibility: visible; pointer-events: auto; transform: none;
  transition: opacity 180ms ease, transform 180ms ease, visibility 0s; }
.panel.slide:not(.open) { transform: translateY(${vertical === "bottom" ? "16px" : "-16px"}); }
.panel.scale:not(.open) { transform: scale(0.92); transform-origin: ${vertical} ${horizontal}; }
@media (max-width: ${mobileMax}px) {
  .panel { inset: 0; width: 100vw; height: 100vh !important; height: 100dvh !important;
    max-width: none; border-radius: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .panel, .panel.open { transition: none; transform: none; }
}
`;
}
