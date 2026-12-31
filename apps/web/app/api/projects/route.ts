import {
  MAX_PROJECT_NAME_CHARS,
  PLAN_LIMITS,
  createProjectBodySchema,
  type CreateProjectResponse,
  type ListProjectsResponse,
} from "@repo/shared";
import {
  errorResponse,
  internalError,
  readJson,
  unauthorized,
} from "../../../lib/projects/http";
import { ensureAccount, readPlan } from "../../../lib/accounts/accounts";
import { createProject, getOwnedProject, listProjects } from "../../../lib/projects/projects";
import { currentUserId } from "../../../lib/projects/session";
import { createOwnerClient } from "../../../lib/supabase/owner";
import { createServiceClient } from "../../../lib/supabase/service";

/** GET /api/projects: the caller's projects, oldest first. */
export async function GET(): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();
  try {
    const body: ListProjectsResponse = { projects: await listProjects(createOwnerClient()) };
    return Response.json(body);
  } catch (cause) {
    return internalError("list projects failed", cause);
  }
}

/** POST /api/projects: creates a project, within the caller's plan limit. */
export async function POST(request: Request): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const input = createProjectBodySchema.safeParse(await readJson(request));
  if (!input.success) {
    return errorResponse("invalid_input", `Send a project name of 1 to ${MAX_PROJECT_NAME_CHARS} characters.`);
  }

  try {
    const owner = createOwnerClient();
    const service = createServiceClient();
    // The account row may not exist yet on a first request; create it first.
    await ensureAccount(service, userId);
    // The plan comes from the database, never from the request.
    const plan = await readPlan(owner);

    const result = await createProject(service, userId, input.data.name, PLAN_LIMITS[plan].projects);
    // ensureAccount just made sure the row exists, so this can't happen.
    if (result.status === "not_found") throw new Error("create_project found no account after ensureAccount");
    if (result.status === "limit_reached") {
      const limit = PLAN_LIMITS[plan].projects;
      return errorResponse(
        "plan_limit_reached",
        `Your plan allows ${limit} project${limit === 1 ? "" : "s"}. Upgrade or delete one to add another.`,
      );
    }

    const project = await getOwnedProject(owner, result.projectId);
    if (!project) throw new Error(`created project ${result.projectId} is not readable`);
    const body: CreateProjectResponse = { project };
    return Response.json(body, { status: 201 });
  } catch (cause) {
    return internalError("create project failed", cause);
  }
}
