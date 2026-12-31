import "server-only";
import type { Database } from "@repo/db";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "./env";

export type ServiceClient = SupabaseClient<Database>;

/**
 * The client with the secret key: it runs as `service_role` and skips RLS.
 * Server only, and only after the route has checked ownership and plan
 * (`docs/project.md` §9). Never use it for owner reads with a manual owner filter.
 *
 * This is the only file that reads SUPABASE_SECRET_KEY.
 */
export function createServiceClient(): ServiceClient {
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = requireEnv("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY);
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
