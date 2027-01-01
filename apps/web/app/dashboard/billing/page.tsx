import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { ManageSubscriptionButton } from "../../../components/billing/ManageSubscriptionButton";
import { ThemedPricingTable } from "../../../components/billing/ThemedPricingTable";
import { UpgradeWatcher } from "../../../components/billing/UpgradeWatcher";
import { Badge } from "../../../components/ui/Badge";
import { Card } from "../../../components/ui/Card";
import { EmptyState } from "../../../components/ui/EmptyState";
import { getCurrentAccount } from "../../../lib/accounts/current";
import { PLAN_NAMES } from "../../../lib/accounts/planName";
import { isBillingReady } from "./billing-status";

export const metadata: Metadata = { title: `Billing · ${APP_NAME}` };

const BILLING_PATH = "/dashboard/billing";
/** Where Clerk's checkout "Continue" returns to. */
const RETURN_URL = `${BILLING_PATH}?upgraded=1`;

type Props = { searchParams: Promise<{ upgraded?: string | string[] }> };

export default async function BillingPage({ searchParams }: Props) {
  // Read on the server, through the owner client (RLS). Never from the client or Clerk's session.
  const { plan } = await getCurrentAccount();
  const justUpgraded = (await searchParams).upgraded === "1";
  // Only a Free owner who isn't waiting on a checkout needs the pricing table.
  const showTable = plan === "free" && !justUpgraded;
  const billingReady = showTable && (await isBillingReady());

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted">Current plan</h2>
          <p className="flex items-center gap-3">
            <span className="text-2xl font-semibold">{PLAN_NAMES[plan]}</span>
            <Badge variant={plan === "pro" ? "solid" : "outline"}>{plan === "pro" ? "Active" : "Default"}</Badge>
          </p>
          {plan === "pro" && <p className="text-sm text-muted">You&apos;re on Pro.</p>}
        </div>
        {plan === "pro" && <ManageSubscriptionButton />}
      </Card>
      {plan === "free" && justUpgraded && <UpgradeWatcher plansHref={BILLING_PATH} />}
      {showTable && billingReady && <ThemedPricingTable returnUrl={RETURN_URL} />}
      {showTable && !billingReady && (
        <EmptyState
          title="Upgrades aren't open yet"
          description="Billing is still being set up. You can keep using the Free plan, and upgrading will be possible here soon."
        />
      )}
    </div>
  );
}

