import type { Database } from "@repo/db";
import { PLANS, type Plan } from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;

/**
 * Creates the account row for a Clerk user if it doesn't exist yet. Plan `free` comes
 * from the column default.
 *
 * It sends `INSERT … ON CONFLICT (clerk_user_id) DO NOTHING`, so it is safe to run on
 * every visit and from two tabs at once, and it never touches an existing row: a `pro`
 * account stays `pro`.
 *
 * Pass the service client (owners can't insert). `clerkUserId` must come from the Clerk
 * session, never from the request.
 */
export async function ensureAccount(service: Client, clerkUserId: string): Promise<void> {
  const { error } = await service
    .from("accounts")
    .upsert({ clerk_user_id: clerkUserId }, { onConflict: "clerk_user_id", ignoreDuplicates: true });
  if (error) throw new Error(`Could not create the account: ${error.message}`);
}

const isPlan = (value: unknown): value is Plan => (PLANS as readonly unknown[]).includes(value);

/**
 * The signed-in owner's plan, read through the owner client. There is no owner filter:
 * RLS returns only the caller's own account row.
 */
export async function readPlan(owner: Client): Promise<Plan> {
  const { data, error } = await owner.from("accounts").select("plan").maybeSingle();
  if (error) throw new Error(`Could not read the plan: ${error.message}`);
  if (!data || !isPlan(data.plan)) throw new Error("No account found for this user.");
  return data.plan;
}
