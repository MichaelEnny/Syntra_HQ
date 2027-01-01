"use client";

import { Show } from "@clerk/nextjs";
import { SubscriptionDetailsButton } from "@clerk/nextjs/experimental";
import { useRouter } from "next/navigation";
import { clerkAppearance } from "../../lib/theme/clerk";
import { useTheme } from "../dashboard/ThemeProvider";
import { Button } from "../ui/Button";

/**
 * "Manage subscription": opens Clerk's subscription details drawer (cancel, payment method),
 * in the dashboard's current theme. After a cancel, the server data is read again.
 */
export function ManageSubscriptionButton() {
  const { resolved } = useTheme();
  const router = useRouter();
  return (
    <Show when="signed-in">
      <SubscriptionDetailsButton
        for="user"
        subscriptionDetailsProps={{ appearance: clerkAppearance(resolved) }}
        onSubscriptionCancel={() => router.refresh()}
      >
        <Button variant="secondary">Manage subscription</Button>
      </SubscriptionDetailsButton>
    </Show>
  );
}
