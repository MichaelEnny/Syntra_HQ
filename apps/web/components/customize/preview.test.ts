import { describe, expect, test } from "vitest";
import { WIDGET_ANIMATIONS, WIDGET_POSITIONS } from "@repo/shared";
import { animationLabel, isHexColor, launcherStyle, panelMotion, placementOf, positionLabel } from "./preview";

describe("placementOf", () => {
  test("splits every position into its corner", () => {
    expect(WIDGET_POSITIONS.map(placementOf)).toEqual([
      { vertical: "bottom", horizontal: "right" },
      { vertical: "bottom", horizontal: "left" },
      { vertical: "top", horizontal: "right" },
      { vertical: "top", horizontal: "left" },
    ]);
  });
});

describe("launcherStyle", () => {
  test("matches the widget's button: color, contrast text, size and shape", () => {
    expect(launcherStyle({ buttonColor: "#000000" })).toMatchObject({
      background: "#000000",
      color: "#ffffff",
      minHeight: 48,
      padding: "0 18px",
      borderRadius: 999,
    });
    expect(launcherStyle({ buttonColor: "#fde047" }).color).toBe("#000000");
  });
});

describe("panelMotion", () => {
  const bottom = placementOf("bottom-right");
  const top = placementOf("top-left");

  test("open is always visible, with no transform", () => {
    for (const animation of WIDGET_ANIMATIONS) {
      expect(panelMotion(animation, bottom, true)).toMatchObject({ opacity: 1, transform: "none" });
    }
  });

  test("closed: fade only fades, slide moves toward its corner, scale shrinks from it", () => {
    expect(panelMotion("fade", bottom, false)).toMatchObject({ opacity: 0 });
    expect(panelMotion("fade", bottom, false).transform).toBeUndefined();
    expect(panelMotion("slide", bottom, false).transform).toBe("translateY(16px)");
    expect(panelMotion("slide", top, false).transform).toBe("translateY(-16px)");
    expect(panelMotion("scale", top, false)).toMatchObject({ transform: "scale(0.92)", transformOrigin: "top left" });
  });
});

describe("labels and colors", () => {
  test("readable labels", () => {
    expect(positionLabel("bottom-right")).toBe("Bottom right");
    expect(animationLabel("scale")).toBe("Scale");
  });

  test("isHexColor accepts #rrggbb only", () => {
    expect(isHexColor("#a1B2c3")).toBe(true);
    for (const bad of ["a1b2c3", "#abc", "#a1b2c3d", "#ggg000", ""]) expect(isHexColor(bad)).toBe(false);
  });
});
