import { APP_NAME } from "@repo/shared";
import type { Metadata } from "next";
import { Badge } from "../../../components/ui/Badge";
import { Card } from "../../../components/ui/Card";
import { getCurrentAccount } from "../../../lib/accounts/current";
import { PLAN_NAMES } from "../../../lib/accounts/planName";

export const metadata: Metadata = { title: `Billing · ${APP_NAME}` };

export default async function BillingPage() {
  // Read on the server, through the owner client (RLS).
  const { plan } = await getCurrentAccount();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
      <Card className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-muted">Current plan</h2>
        <p className="flex items-center gap-3">
          <span className="text-2xl font-semibold">{PLAN_NAMES[plan]}</span>
          <Badge variant={plan === "pro" ? "solid" : "outline"}>{plan === "pro" ? "Active" : "Default"}</Badge>
        </p>
      </Card>
    </div>
  );
}
