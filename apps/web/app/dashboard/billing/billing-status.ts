import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { PRO_PLAN_SLUG } from "../../../lib/billing/plan-sync";

/**
 * Whether Clerk Billing is set up: Billing enabled, with a user plan whose slug is `pro`.
 * Clerk's billing components render nothing when Billing is off, so the page checks first
 * and shows a calm message instead. Any failure counts as "not set up".
 */
export async function isBillingReady(): Promise<boolean> {
  try {
    const clerk = await clerkClient();
    const { data } = await clerk.billing.getPlanList({ payerType: "user" });
    return data.some((plan) => plan.slug === PRO_PLAN_SLUG);
  } catch (cause) {
    console.warn("billing page: Clerk Billing is not available:", cause instanceof Error ? cause.message : cause);
    return false;
  }
}
