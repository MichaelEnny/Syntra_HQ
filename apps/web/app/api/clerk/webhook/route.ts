import { clerkClient } from "@clerk/nextjs/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { errorResponse } from "../../../../lib/projects/http";
import { planChangeUserId, planFromSubscription, savePlan } from "../../../../lib/billing/plan-sync";
import { createServiceClient } from "../../../../lib/supabase/service";

const LOG = "clerk webhook";

/**
 * POST /api/clerk/webhook: keeps `accounts.plan` in step with Clerk Billing.
 *
 * The signature is checked before anything else. A Pro subscription item going active or
 * ended triggers a sync: the plan written is the one Clerk holds now, read from its Backend
 * API, so a late or replayed event can't undo a newer change. Every other event gets 200 and
 * is ignored. A failed sync returns 500, so Clerk retries it.
 *
 * Logs carry the event type, event ID and user ID only.
 */
export async function POST(request: NextRequest): Promise<Response> {
  // Read per request, so the build works without it.
  const signingSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!signingSecret) {
    console.error(`${LOG}: CLERK_WEBHOOK_SIGNING_SECRET is not set; no event can be verified`);
    return errorResponse("internal_error", "The webhook is not configured.");
  }

  const eventId = request.headers.get("svix-id") ?? "none";
  let event;
  try {
    event = await verifyWebhook(request, { signingSecret });
  } catch {
    console.warn(`${LOG}: rejected an event with a bad or missing signature (id ${eventId})`);
    return errorResponse("invalid_input", "The webhook signature is not valid.");
  }

  const userId = planChangeUserId(event);
  if (!userId) return Response.json({ ignored: true });

  try {
    const clerk = await clerkClient();
    const plan = planFromSubscription(await clerk.billing.getUserBillingSubscription(userId));
    await savePlan(createServiceClient(), userId, plan);
    console.info(`${LOG}: ${event.type} ${eventId} user ${userId} → ${plan}`);
    return Response.json({ plan });
  } catch (cause) {
    // The cause comes from Clerk's API or the database, never from the event payload.
    const reason = cause instanceof Error ? cause.message : String(cause);
    console.error(`${LOG}: ${event.type} ${eventId} user ${userId} failed; Clerk will retry: ${reason}`);
    return errorResponse("internal_error", "Could not update the plan. Try again.");
  }
}
