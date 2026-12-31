import { DEFAULT_WIDGET_CONFIG } from "@repo/shared";
import { describe, expect, test } from "vitest";
import { toPlan, toWidgetConfig } from "./config";

const ROW = {
  button_color: "#123456",
  position: "bottom-left",
  label: "Help",
  animation: "scale",
  header_text: "Support",
  show_badge: true,
};

describe("toWidgetConfig", () => {
  test("maps a stored row to a WidgetConfig", () => {
    expect(toWidgetConfig(ROW)).toEqual({
      buttonColor: "#123456",
      position: "bottom-left",
      label: "Help",
      animation: "scale",
      headerText: "Support",
      showBadge: true,
    });
  });

  test("a position or animation outside the allowed values falls back to the default", () => {
    const config = toWidgetConfig({ ...ROW, position: "middle", animation: "spin" });
    expect(config.position).toBe(DEFAULT_WIDGET_CONFIG.position);
    expect(config.animation).toBe(DEFAULT_WIDGET_CONFIG.animation);
  });
});

describe("toPlan", () => {
  test.each([
    ["free", "free"],
    ["pro", "pro"],
    ["enterprise", "free"],
    ["", "free"],
    [null, "free"],
    [undefined, "free"],
  ] as const)("%s → %s", (value, plan) => {
    expect(toPlan(value)).toBe(plan);
  });
});
