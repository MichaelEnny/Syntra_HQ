import { auth } from "@clerk/nextjs/server";
import type { Database } from "@repo/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env";

export type OwnerClient = SupabaseClient<Database>;

/** The signed-in owner's Clerk session token, or null when no one is signed in. */
export type GetToken = () => Promise<string | null>;

async function clerkSessionToken(): Promise<string | null> {
  const { getToken } = await auth();
  return getToken();
}

/**
 * The client for owner reads. It sends the publishable key and the owner's Clerk
 * session token, so Postgres runs as `authenticated` and RLS limits it to the
 * owner's own rows. With no session it runs as `anon`, which may read nothing.
 *
 * `getToken` is for tests and scripts; the app uses the current request's session.
 */
export function createOwnerClient(getToken: GetToken = clerkSessionToken): OwnerClient {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = requireEnv(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
  return createClient<Database>(url, key, {
    accessToken: async () => (await getToken()) ?? null,
  });
}
