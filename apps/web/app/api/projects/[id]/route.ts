import {
  MAX_PROJECT_NAME_CHARS,
  updateProjectBodySchema,
  updateProjectParamsSchema,
  deleteProjectParamsSchema,
  type UpdateProjectResponse,
} from "@repo/shared";
import {
  errorResponse,
  internalError,
  notFound,
  readJson,
  unauthorized,
} from "../../../../lib/projects/http";
import { removeProjectFiles } from "../../../../lib/knowledge/files";
import { deleteProject, getOwnedProject, renameProject } from "../../../../lib/projects/projects";
import { currentUserId } from "../../../../lib/projects/session";
import { createOwnerClient } from "../../../../lib/supabase/owner";
import { createServiceClient } from "../../../../lib/supabase/service";

interface Context {
  params: Promise<{ id: string }>;
}

/** PATCH /api/projects/:id: renames the caller's project. */
export async function PATCH(request: Request, { params }: Context): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();

  const path = updateProjectParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");
  const input = updateProjectBodySchema.safeParse(await readJson(request));
  if (!input.success) {
    return errorResponse("invalid_input", `Send a project name of 1 to ${MAX_PROJECT_NAME_CHARS} characters.`);
  }

  try {
    // The owner client: RLS lets an owner rename only their own project.
    const project = await renameProject(createOwnerClient(), path.data.id, input.data.name);
    if (!project) return notFound();
    const body: UpdateProjectResponse = { project };
    return Response.json(body);
  } catch (cause) {
    return internalError("rename project failed", cause);
  }
}

/** DELETE /api/projects/:id: deletes the caller's project, its files and everything in it. */
export async function DELETE(_request: Request, { params }: Context): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();

  const path = deleteProjectParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");

  try {
    const owner = createOwnerClient();
    // RLS: another owner's project reads as missing, so it's a 404 too.
    if (!(await getOwnedProject(owner, path.data.id))) return notFound();

    // Files first, with the service client now that ownership is checked. If any
    // can't be removed, this throws and the project is kept (500), so its files
    // are never orphaned. The database rows go with the project (cascade).
    await removeProjectFiles(createServiceClient(), path.data.id);

    // The owner client: RLS lets an owner delete only their own project.
    if (!(await deleteProject(owner, path.data.id))) return notFound();
    return new Response(null, { status: 204 });
  } catch (cause) {
    return internalError("delete project failed", cause);
  }
}
