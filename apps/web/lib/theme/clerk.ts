import type { ResolvedTheme } from "./preference";

/**
 * Token values from `app/globals.css`, for Clerk's UserButton popover. Clerk renders the
 * popover at the end of <body>, outside the dashboard's `data-theme` wrapper, so the CSS
 * variables there are the page defaults. A test checks these match globals.css.
 */
export const CLERK_THEME_TOKENS = {
  light: { bg: "#f4f4f5", fg: "#09090b", muted: "#46464d", danger: "#a3001b" },
  dark: { bg: "#09090b", fg: "#fafafa", muted: "#bdbdc6", danger: "#ff9b9b" },
} as const satisfies Record<ResolvedTheme, Record<"bg" | "fg" | "muted" | "danger", string>>;

/** Clerk `appearance` that matches the dashboard theme. Monochrome, like the rest of it. */
export function clerkAppearance(theme: ResolvedTheme) {
  const t = CLERK_THEME_TOKENS[theme];
  return {
    variables: {
      colorBackground: t.bg,
      colorForeground: t.fg,
      colorMutedForeground: t.muted,
      colorNeutral: t.fg,
      colorPrimary: t.fg,
      colorPrimaryForeground: t.bg,
      colorInput: t.bg,
      colorInputForeground: t.fg,
      colorDanger: t.danger,
    },
  };
}
