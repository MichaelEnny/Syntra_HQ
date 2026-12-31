"use client";

import { UserButton } from "@clerk/nextjs";
import { clerkAppearance } from "../../lib/theme/clerk";
import { useTheme } from "./ThemeProvider";

/** Clerk's UserButton, with its popover in the dashboard's current theme. */
export function ThemedUserButton() {
  const { resolved } = useTheme();
  return <UserButton appearance={clerkAppearance(resolved)} />;
}
