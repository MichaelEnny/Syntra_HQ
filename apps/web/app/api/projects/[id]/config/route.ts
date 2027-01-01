import {
  updateConfigBodySchema,
  updateConfigParamsSchema,
  type UpdateConfigResponse,
} from "@repo/shared";
import { ensureAccount, readPlan } from "../../../../../lib/accounts/accounts";
import {
  errorResponse,
  internalError,
  notFound,
  readJson,
  unauthorized,
} from "../../../../../lib/projects/http";
import { getOwnedProject } from "../../../../../lib/projects/projects";
import { currentUserId } from "../../../../../lib/projects/session";
import { createOwnerClient } from "../../../../../lib/supabase/owner";
import { createServiceClient } from "../../../../../lib/supabase/service";
import { updateWidgetConfig } from "../../../../../lib/widget/update";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * PATCH /api/projects/:id/config: saves the sent fields of the widget's look (Pro only).
 * The public config route caches for 60 s, so a saved change reaches the widget within
 * about a minute.
 */
export async function PATCH(request: Request, { params }: Context): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const path = updateConfigParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");

  try {
    const owner = createOwnerClient();
    // RLS: another owner's project reads as missing, so it's a 404 with nothing written.
    if (!(await getOwnedProject(owner, path.data.id))) return notFound();

    const input = updateConfigBodySchema.safeParse(await readJson(request));
    if (!input.success) {
      return errorResponse("invalid_input", "Send one or more valid widget settings.");
    }

    // The plan comes from the database, never from the request.
    const service = createServiceClient();
    await ensureAccount(service, userId);
    if ((await readPlan(owner)) !== "pro") {
      return errorResponse("plan_required", "Customizing the widget needs the Pro plan.");
    }

    // Ownership and plan are checked: the service client may write now.
    const config = await updateWidgetConfig(service, path.data.id, input.data);
    if (!config) throw new Error(`project ${path.data.id} has no widget config`);
    const body: UpdateConfigResponse = { config };
    return Response.json(body);
  } catch (cause) {
    return internalError("update widget config failed", cause);
  }
}
