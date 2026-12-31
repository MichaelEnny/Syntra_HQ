import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CLERK_THEME_TOKENS, clerkAppearance } from "./clerk";
import { parseThemePreference, resolveTheme, themeCookie } from "./preference";

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
const block = (theme: "light" | "dark") => css.split(`[data-theme="${theme}"] {`)[1]!.split("}")[0]!;
const value = (theme: "light" | "dark", name: string) => block(theme).match(new RegExp(`--theme-${name}: ([^;]+);`))?.[1];

describe("parseThemePreference", () => {
  test.each(["light", "dark", "system"])("%s is kept", (v) => expect(parseThemePreference(v)).toBe(v));
  test.each([undefined, null, "", "Dark", "blue", "light; x=1"])("%j falls back to system", (v) =>
    expect(parseThemePreference(v)).toBe("system"),
  );
});

describe("resolveTheme", () => {
  test("light and dark ignore the OS", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
  test("system follows the OS", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

test("themeCookie stores the choice for a year on every path", () => {
  expect(themeCookie("dark")).toBe("theme=dark; Path=/; Max-Age=31536000; SameSite=Lax");
});

describe.each(["light", "dark"] as const)("Clerk colors match globals.css (%s)", (theme) => {
  test.each(["bg", "fg", "muted", "danger"] as const)("%s", (name) => {
    expect(CLERK_THEME_TOKENS[theme][name]).toBe(value(theme, name));
  });
  test("appearance uses them", () => {
    const v = clerkAppearance(theme).variables;
    expect(v.colorBackground).toBe(value(theme, "bg"));
    expect(v.colorForeground).toBe(value(theme, "fg"));
  });
});
