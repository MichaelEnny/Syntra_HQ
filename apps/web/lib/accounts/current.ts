import "server-only";
import { auth } from "@clerk/nextjs/server";
import type { Plan } from "@repo/shared";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SIGN_IN_PATH } from "../auth/routes";
import { createOwnerClient } from "../supabase/owner";
import { createServiceClient } from "../supabase/service";
import { ensureAccount, readPlan } from "./accounts";

export interface CurrentAccount {
  plan: Plan;
}

/**
 * The signed-in owner's plan. First it creates the owner's account row if it's missing
 * (`ensureAccount`, through the service client, keyed by the Clerk session's user ID;
 * an existing row is left as it is). Then it reads the plan through the owner client,
 * so RLS returns only the owner's own row.
 *
 * Runs once per request (React `cache`): the dashboard layout and its pages render in
 * parallel and both call this, so a page never reads before the row exists.
 *
 * The user ID comes only from the Clerk session.
 */
export const getCurrentAccount = cache(async (): Promise<CurrentAccount> => {
  const { userId } = await auth();
  // The proxy already sends signed-out visitors to sign-in; this is a second check.
  if (!userId) redirect(SIGN_IN_PATH);

  await ensureAccount(createServiceClient(), userId);
  return { plan: await readPlan(createOwnerClient()) };
});
