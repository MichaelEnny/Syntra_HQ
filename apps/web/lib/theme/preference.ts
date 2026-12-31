/** The owner's dashboard theme choice. `system` follows the OS setting. */
export const THEME_PREFERENCES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = "light" | "dark";

export const THEME_COOKIE = "theme";
export const DEFAULT_THEME_PREFERENCE: ThemePreference = "system";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** A cookie value as a preference. Anything else, or no cookie, is the default (System). */
export function parseThemePreference(value: string | undefined | null): ThemePreference {
  return (THEME_PREFERENCES as readonly string[]).includes(value ?? "")
    ? (value as ThemePreference)
    : DEFAULT_THEME_PREFERENCE;
}

/** The `document.cookie` string that stores a preference for a year, for every path. */
export function themeCookie(preference: ThemePreference): string {
  return `${THEME_COOKIE}=${preference}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax`;
}

/** The theme actually shown. */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return preference;
}
