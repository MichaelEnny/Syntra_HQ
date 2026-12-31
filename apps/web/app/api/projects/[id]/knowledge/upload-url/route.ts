import {
  MAX_KNOWLEDGE_FILE_BYTES,
  MAX_KNOWLEDGE_TITLE_CHARS,
  PLAN_LIMITS,
  createUploadUrlBodySchema,
  createUploadUrlParamsSchema,
  getKnowledgeFileType,
  type CreateUploadUrlResponse,
} from "@repo/shared";
import { ensureAccount, readPlan } from "../../../../../../lib/accounts/accounts";
import {
  errorResponse,
  internalError,
  notFound,
  readJson,
  unauthorized,
} from "../../../../../../lib/projects/http";
import { getOwnedProject } from "../../../../../../lib/projects/projects";
import { currentUserId } from "../../../../../../lib/projects/session";
import { createOwnerClient } from "../../../../../../lib/supabase/owner";
import { createServiceClient } from "../../../../../../lib/supabase/service";
import { KNOWLEDGE_BUCKET, readOwnSource, storageKeyFor } from "./upload";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/projects/:id/knowledge/upload-url: reserves a file source as
 * `uploading` (it counts toward the plan's limit) and returns a one-time signed
 * URL the browser uploads the file to. Files never pass through our routes:
 * Vercel caps request bodies at 4.5 MB. The declared name and size are checked
 * here; finalize checks the real bytes.
 */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const path = createUploadUrlParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");
  const projectId = path.data.id;

  try {
    const owner = createOwnerClient();
    // RLS: another owner's project reads as missing, so it's a 404 too.
    if (!(await getOwnedProject(owner, projectId))) return notFound();

    const input = createUploadUrlBodySchema.safeParse(await readJson(request));
    if (!input.success) {
      return errorResponse(
        "invalid_input",
        `Send a PDF, MD or TXT file name of up to ${MAX_KNOWLEDGE_TITLE_CHARS} characters and a size of at most ${MAX_KNOWLEDGE_FILE_BYTES / 1024 / 1024} MB.`,
      );
    }
    const fileName = input.data.fileName;
    // The schema already refused other extensions; this narrows the type.
    const type = getKnowledgeFileType(fileName);
    if (!type) return errorResponse("invalid_input", "Use a PDF, MD or TXT file.");

    // The plan comes from the database, never from the request.
    const service = createServiceClient();
    await ensureAccount(service, userId);
    const plan = await readPlan(owner);
    const limit = PLAN_LIMITS[plan].knowledgeSources;

    const storageKey = storageKeyFor(projectId, fileName, type);
    const { data, error } = await service.rpc("reserve_knowledge_source", {
      p_project_id: projectId,
      p_title: fileName,
      p_type: type,
      p_storage_key: storageKey,
      p_source_limit: limit,
    });
    if (error) throw new Error(`reserve_knowledge_source failed: ${error.message}`);
    const result = data[0];
    if (!result) throw new Error("reserve_knowledge_source returned no row");
    if (result.status === "not_found") return notFound();
    if (result.status === "limit_reached") {
      return errorResponse(
        "plan_limit_reached",
        `Your plan allows ${limit} knowledge source${limit === 1 ? "" : "s"} per project. Upgrade or delete one to add another.`,
      );
    }
    if (result.status !== "ok") throw new Error(`reserve_knowledge_source returned ${result.status}`);
    const sourceId = result.source_id;

    // A one-time signed URL for exactly this key in the private bucket. Never a public URL.
    const signed = await service.storage.from(KNOWLEDGE_BUCKET).createSignedUploadUrl(storageKey);
    if (signed.error) {
      // Give the reservation back rather than hold a slot for 2 hours.
      await service.from("knowledge_sources").delete().eq("id", sourceId).eq("project_id", projectId);
      throw new Error(`createSignedUploadUrl failed: ${signed.error.message}`);
    }

    const body: CreateUploadUrlResponse = {
      source: await readOwnSource(owner, sourceId),
      uploadUrl: signed.data.signedUrl,
    };
    return Response.json(body, { status: 201 });
  } catch (cause) {
    return internalError("create upload url failed", cause);
  }
}
