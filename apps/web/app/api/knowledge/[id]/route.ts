import { deleteKnowledgeParamsSchema } from "@repo/shared";
import { removeObjects } from "../../../../lib/knowledge/files";
import { errorResponse, internalError, unauthorized } from "../../../../lib/projects/http";
import { currentUserId } from "../../../../lib/projects/session";
import { createOwnerClient } from "../../../../lib/supabase/owner";
import { createServiceClient } from "../../../../lib/supabase/service";

interface Context {
  params: Promise<{ id: string }>;
}

const sourceNotFound = () => errorResponse("not_found", "No such knowledge source.");

/**
 * DELETE /api/knowledge/:id: deletes one of the caller's knowledge sources, its
 * file and its chunks. The file goes first: if it can't be removed, the source is
 * kept (500), so no file is ever left without a row pointing at it.
 */
export async function DELETE(_request: Request, { params }: Context): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();

  const path = deleteKnowledgeParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The source id is not valid.");

  try {
    // The owner client: RLS returns the source only if it's in one of the caller's
    // projects. Missing and not theirs look the same.
    const { data: source, error } = await createOwnerClient()
      .from("knowledge_sources")
      .select("id, project_id, storage_key")
      .eq("id", path.data.id)
      .maybeSingle();
    if (error) throw new Error(`read source failed: ${error.message}`);
    if (!source) return sourceNotFound();

    // Ownership is checked: the service client may now touch Storage and the row.
    const service = createServiceClient();
    if (source.storage_key) await removeObjects(service, [source.storage_key]);

    // Chunks go with the row (ON DELETE CASCADE).
    const deleted = await service
      .from("knowledge_sources")
      .delete()
      .eq("id", source.id)
      .eq("project_id", source.project_id);
    if (deleted.error) throw new Error(`delete source failed: ${deleted.error.message}`);

    return new Response(null, { status: 204 });
  } catch (cause) {
    return internalError("delete knowledge source failed", cause);
  }
}
