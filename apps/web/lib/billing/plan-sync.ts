import type { Database } from "@repo/db";
import type { Plan } from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The Clerk Billing plan slug that grants Pro. Every other plan (including `free`) is ignored. */
export const PRO_PLAN_SLUG = "pro";

/** The subscription item events that can change the plan. `canceled` keeps Pro until `ended`. */
const PLAN_EVENTS = new Set(["subscriptionItem.active", "subscriptionItem.ended"]);

/**
 * Item statuses that still grant Pro. `canceled` keeps the plan until the paid period ends;
 * `past_due` keeps it while Clerk retries the charge. Clerk sends `ended` when access stops.
 */
const PRO_STATUSES = new Set(["active", "canceled", "past_due"]);

/** The parts of a verified Clerk webhook event this module reads. */
export interface BillingEvent {
  type: string;
  data: unknown;
}

/** The parts of Clerk's `BillingSubscription` this module reads. */
export interface CurrentSubscription {
  subscriptionItems: readonly { status: string; plan: { slug: string } | null }[];
}

type Client = SupabaseClient<Database>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * The Clerk user ID whose plan the event may change, or null when the event is ignored:
 * another event type, another plan, or a payer that is an organization, not a user.
 */
export function planChangeUserId(event: BillingEvent): string | null {
  if (!PLAN_EVENTS.has(event.type) || !isRecord(event.data)) return null;
  const { plan, payer } = event.data;
  if (!isRecord(plan) || plan.slug !== PRO_PLAN_SLUG) return null;
  if (!isRecord(payer) || typeof payer.user_id !== "string" || payer.user_id === "") return null;
  return payer.user_id;
}

/**
 * The plan the user has now, from Clerk's current subscription rather than the event: events
 * can arrive late or out of order, so the state Clerk holds now is the one to write.
 */
export function planFromSubscription(subscription: CurrentSubscription): Plan {
  const hasPro = subscription.subscriptionItems.some(
    (item) => item.plan?.slug === PRO_PLAN_SLUG && PRO_STATUSES.has(item.status),
  );
  return hasPro ? "pro" : "free";
}

/**
 * Writes the plan, creating the account row if the owner hasn't visited the dashboard yet.
 * `INSERT … ON CONFLICT (clerk_user_id) DO UPDATE SET plan`, so a replay writes the same value.
 *
 * Pass the service client (owners can't write their plan). This is the only place the plan is written.
 */
export async function savePlan(service: Client, clerkUserId: string, plan: Plan): Promise<void> {
  const { error } = await service
    .from("accounts")
    .upsert({ clerk_user_id: clerkUserId, plan }, { onConflict: "clerk_user_id" });
  if (error) throw new Error(`Could not save the plan: ${error.message}`);
}
