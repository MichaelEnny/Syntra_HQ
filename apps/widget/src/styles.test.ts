import { describe, expect, test } from "vitest";
import { EMBED_MOBILE_BREAKPOINT_PX, type WidgetConfig } from "./shared";
import { textColorFor, widgetCss } from "./styles";

const base: WidgetConfig = {
  buttonColor: "#000000",
  position: "bottom-right",
  label: "Chat",
  animation: "fade",
  headerText: "Chat",
  showBadge: true,
};

describe("widgetCss", () => {
  test.each([
    ["bottom-right", "bottom: 20px; right: 20px"],
    ["bottom-left", "bottom: 20px; left: 20px"],
    ["top-right", "top: 20px; right: 20px"],
    ["top-left", "top: 20px; left: 20px"],
  ] as const)("places the button %s", (position, rule) => {
    expect(widgetCss({ ...base, position })).toContain(rule);
  });

  test("the panel fills the screen below the shared mobile breakpoint", () => {
    expect(widgetCss(base)).toContain(`@media (max-width: ${EMBED_MOBILE_BREAKPOINT_PX - 0.02}px)`);
  });

  test("reduced motion turns the open animation off", () => {
    expect(widgetCss(base)).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*transition: none/);
  });
});

test("button text is readable on light and dark colors", () => {
  expect(textColorFor("#000000")).toBe("#ffffff");
  expect(textColorFor("#ffffff")).toBe("#000000");
  expect(textColorFor("#ffd400")).toBe("#000000");
  expect(textColorFor("#1d4ed8")).toBe("#ffffff");
});
