import type { Database } from "@repo/db";
import { PLANS, type Plan, type Project } from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

type Client = SupabaseClient<Database>;
type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];

/** The columns a `Project` needs. */
export const PROJECT_COLUMNS =
  "id, owner_id, name, public_key, messages_used, period_start, created_at";

export function toProject(row: ProjectRow): Project {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    publicKey: row.public_key,
    messagesUsed: row.messages_used,
    periodStart: row.period_start,
    createdAt: row.created_at,
  };
}

/** A failed database call. The message is for the server log only. */
export class DatabaseError extends Error {}

/** The caller's projects, oldest first. Use the owner client: RLS limits it to them. */
export async function listProjects(owner: Client): Promise<Project[]> {
  const { data, error } = await owner
    .from("projects")
    .select(PROJECT_COLUMNS)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new DatabaseError(error.message);
  return data.map(toProject);
}

/**
 * The project if the caller owns it, else null (missing and not owned look the
 * same, so a 404 tells nothing about other owners). Use it before any
 * service-client write to a project (docs/project.md §9).
 */
export async function getOwnedProject(owner: Client, id: string): Promise<Project | null> {
  const { data, error } = await owner
    .from("projects")
    .select(PROJECT_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new DatabaseError(error.message);
  return data ? toProject(data) : null;
}

/**
 * The caller's plan, read from their own account row through the owner client,
 * never from the request. Null when the row doesn't exist yet (the first
 * sign-in creates it, P1F-T08).
 */
export async function getOwnPlan(owner: Client, userId: string): Promise<Plan | null> {
  const { data, error } = await owner
    .from("accounts")
    .select("plan")
    .eq("clerk_user_id", userId)
    .maybeSingle();
  if (error) throw new DatabaseError(error.message);
  if (!data) return null;
  // An unknown value gets Free, the plan that allows least.
  return (PLANS as readonly string[]).includes(data.plan) ? (data.plan as Plan) : "free";
}

export type CreateProjectResult =
  | { status: "ok"; projectId: string }
  | { status: "limit_reached" }
  | { status: "not_found" };

/**
 * Creates a project with `create_project`, which checks the limit under a lock.
 * Service client only, after the route has the caller's id and plan.
 */
export async function createProject(
  service: Client,
  ownerId: string,
  name: string,
  projectLimit: number,
): Promise<CreateProjectResult> {
  const { data, error } = await service.rpc("create_project", {
    p_owner_id: ownerId,
    p_name: name,
    p_project_limit: projectLimit,
  });
  if (error) throw new DatabaseError(error.message);
  const row = data[0];
  if (row?.status === "ok" && row.project_id) return { status: "ok", projectId: row.project_id };
  if (row?.status === "limit_reached") return { status: "limit_reached" };
  if (row?.status === "not_found") return { status: "not_found" };
  throw new DatabaseError(`create_project returned ${JSON.stringify(row)}`);
}

/** Renames the caller's project. Null when it doesn't exist or isn't theirs. */
export async function renameProject(owner: Client, id: string, name: string): Promise<Project | null> {
  const { data, error } = await owner
    .from("projects")
    .update({ name })
    .eq("id", id)
    .select(PROJECT_COLUMNS)
    .maybeSingle();
  if (error) throw new DatabaseError(error.message);
  return data ? toProject(data) : null;
}

/** Deletes the caller's project and everything in it. False when it doesn't exist or isn't theirs. */
export async function deleteProject(owner: Client, id: string): Promise<boolean> {
  const { data, error } = await owner.from("projects").delete().eq("id", id).select("id");
  if (error) throw new DatabaseError(error.message);
  return data.length > 0;
}
