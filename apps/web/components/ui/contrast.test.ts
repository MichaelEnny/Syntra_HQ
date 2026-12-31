import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

type Rgb = [number, number, number];

function token(theme: "light" | "dark", name: string): string {
  const block = css.split(`[data-theme="${theme}"] {`)[1]?.split("}")[0];
  const value = block?.match(new RegExp(`--theme-${name}: ([^;]+);`))?.[1];
  if (!value) throw new Error(`missing --theme-${name} in the ${theme} theme`);
  return value;
}

function hex(value: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
}

/** The glass color as seen over a solid backdrop. */
function over(glass: string, backdrop: Rgb): Rgb {
  const [r = 0, g = 0, b = 0, alpha = 1] = (glass.match(/[\d.]+/g) ?? []).map(Number);
  return [r, g, b].map((c, i) => c * alpha + (backdrop[i] ?? 0) * (1 - alpha)) as Rgb;
}

function luminance(color: Rgb): number {
  const [r = 0, g = 0, b = 0] = color.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

describe.each(["light", "dark"] as const)("%s theme contrast on glass", (theme) => {
  // The page behind a panel ranges from the background color to the glow.
  const panels = ["bg", "glow"].map((name) => over(token(theme, "glass"), hex(token(theme, name))));

  test.each(["fg", "muted", "danger"])("%s text is at least 4.5:1", (name) => {
    for (const panel of panels) {
      expect(contrast(hex(token(theme, name)), panel)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("field borders are at least 3:1", () => {
    for (const panel of panels) {
      expect(contrast(hex(token(theme, "field")), panel)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("system theme", () => {
  const systemDark = css.split('@media (prefers-color-scheme: dark) {')[1]?.split('[data-theme="system"] {')[1]?.split("}")[0];
  const declarations = (block: string | undefined) =>
    (block ?? "").split(";").map((d) => d.trim()).filter(Boolean).sort();

  test("uses the light tokens by default", () => {
    expect(css).toMatch(/:root,\s*\[data-theme="system"\],\s*\[data-theme="light"\] \{/);
  });

  test("uses exactly the dark tokens when the OS prefers dark", () => {
    const dark = css.split('[data-theme="dark"] {')[1]?.split("}")[0];
    expect(declarations(systemDark)).toEqual(declarations(dark));
    expect(declarations(systemDark).length).toBeGreaterThan(5);
  });
});
