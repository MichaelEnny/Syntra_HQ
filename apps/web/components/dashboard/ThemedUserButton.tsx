"use client";

import { UserButton } from "@clerk/nextjs";
import { clerkAppearance } from "../../lib/theme/clerk";
import { useTheme } from "./ThemeProvider";

/**
 * The trigger as a 44 px tap target, with the dashboard's focus ring: Clerk's own ring
 * is a faint 12% shadow that's hard to see in either theme.
 */
export const USER_BUTTON_TRIGGER_CLASSES =
  "size-11! justify-center! rounded-control! shadow-none! focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-fg!";

/** Clerk's UserButton, with its popover in the dashboard's current theme. */
export function ThemedUserButton() {
  const { resolved } = useTheme();
  return (
    <UserButton
      appearance={{ ...clerkAppearance(resolved), elements: { userButtonTrigger: USER_BUTTON_TRIGGER_CLASSES } }}
    />
  );
}
