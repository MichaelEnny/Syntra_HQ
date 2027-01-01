"use client";

import { PricingTable } from "@clerk/nextjs";
import { clerkAppearance } from "../../lib/theme/clerk";
import { useTheme } from "../dashboard/ThemeProvider";
import { LoadingState } from "../ui/LoadingState";

/**
 * Clerk's pricing table and its checkout drawer, in the dashboard's current theme. After
 * checkout, "Continue" comes back to `returnUrl`, where the page waits for the webhook.
 */
export function ThemedPricingTable({ returnUrl }: { returnUrl: string }) {
  const { resolved } = useTheme();
  const appearance = clerkAppearance(resolved);
  return (
    <PricingTable
      for="user"
      appearance={appearance}
      checkoutProps={{ appearance }}
      newSubscriptionRedirectUrl={returnUrl}
      fallback={<LoadingState label="Loading plans…" />}
    />
  );
}
