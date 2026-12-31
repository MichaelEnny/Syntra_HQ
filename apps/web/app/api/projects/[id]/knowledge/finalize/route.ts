import type { Database } from "@repo/db";
import {
  KNOWLEDGE_FILE_TYPES,
  MAX_KNOWLEDGE_FILE_BYTES,
  finalizeUploadBodySchema,
  finalizeUploadParamsSchema,
  type FinalizeUploadResponse,
  type KnowledgeFileType,
} from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { extractText } from "../../../../../../lib/knowledge/extract";
import { processSource } from "../../../../../../lib/knowledge/process";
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
import { KNOWLEDGE_BUCKET, looksLikePdf, readOwnSource } from "../upload-url/upload";

// Extraction and embedding run after the response, in after(). 300 s is the Hobby
// plan's maximum; processSource stops starting new work at 240 s.
export const maxDuration = 300;

interface Context {
  params: Promise<{ id: string }>;
}

type Service = SupabaseClient<Database>;
interface Claimed {
  sourceId: string;
  projectId: string;
  storageKey: string;
}

/** Deletes the file and marks the source failed. Logs, never throws. */
async function refuse(service: Service, claimed: Claimed, reason: string): Promise<void> {
  const removed = await service.storage.from(KNOWLEDGE_BUCKET).remove([claimed.storageKey]);
  const marked = await service
    .from("knowledge_sources")
    .update({ status: "failed" })
    .eq("id", claimed.sourceId)
    .eq("project_id", claimed.projectId);
  console.error("Knowledge upload refused", {
    sourceId: claimed.sourceId,
    projectId: claimed.projectId,
    reason,
    ...(removed.error && { removeError: removed.error.message }),
    ...(marked.error && { statusError: marked.error.message }),
  });
}

/**
 * POST /api/projects/:id/knowledge/finalize: after the browser has uploaded the
 * file, claims the source once (`uploading` → `processing`), checks the real file,
 * answers with the source, then extracts and processes it after the response.
 *
 * - A second call, or another project's source: 404 (the claim matches nothing).
 * - A reservation 2 hours or older: 404 with an "expired" message. The shared
 *   error codes have no 410, and adding one would change the contract.
 * - A missing, empty, oversize or not-really-PDF file: deleted, source marked
 *   `failed`, 400.
 */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();

  const path = finalizeUploadParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");
  const projectId = path.data.id;

  try {
    const owner = createOwnerClient();
    // RLS: another owner's project reads as missing, so it's a 404 too.
    if (!(await getOwnedProject(owner, projectId))) return notFound();

    const input = finalizeUploadBodySchema.safeParse(await readJson(request));
    if (!input.success) return errorResponse("invalid_input", "Send the sourceId from upload-url.");
    const sourceId = input.data.sourceId;

    // Service client, now that ownership is checked. The claim also checks that the
    // source belongs to this project.
    const service = createServiceClient();
    const { data, error } = await service.rpc("claim_knowledge_source", {
      p_project_id: projectId,
      p_source_id: sourceId,
    });
    if (error) throw new Error(`claim_knowledge_source failed: ${error.message}`);
    const claim = data[0];
    if (!claim) throw new Error("claim_knowledge_source returned no row");
    if (claim.status === "not_found") return errorResponse("not_found", "No such upload, or it's already finalized.");
    if (claim.status === "expired") return errorResponse("not_found", "This upload expired. Upload the file again.");
    if (claim.status !== "ok") throw new Error(`claim_knowledge_source returned ${claim.status}`);

    const type = KNOWLEDGE_FILE_TYPES.find((t): t is KnowledgeFileType => t === claim.type);
    if (!type || !claim.storage_key) throw new Error(`claimed source ${sourceId} is not a file`);
    const claimed: Claimed = { sourceId, projectId, storageKey: claim.storage_key };

    // Check the real file, never the declared name or size alone.
    const download = await service.storage.from(KNOWLEDGE_BUCKET).download(claimed.storageKey);
    if (download.error) {
      await refuse(service, claimed, `download failed: ${download.error.message}`);
      return errorResponse("invalid_input", "The file wasn't uploaded. Upload it again.");
    }
    const bytes = new Uint8Array(await download.data.arrayBuffer());
    if (bytes.byteLength === 0) {
      await refuse(service, claimed, "empty file");
      return errorResponse("invalid_input", "The file is empty.");
    }
    if (bytes.byteLength > MAX_KNOWLEDGE_FILE_BYTES) {
      await refuse(service, claimed, `file is ${bytes.byteLength} bytes`);
      return errorResponse("invalid_input", `The file is larger than ${MAX_KNOWLEDGE_FILE_BYTES / 1024 / 1024} MB.`);
    }
    if (type === "pdf" && !looksLikePdf(bytes)) {
      await refuse(service, claimed, "not a PDF");
      return errorResponse("invalid_input", "The file isn't a valid PDF.");
    }

    after(async () => {
      const extracted = await extractText(type, bytes);
      if (!extracted.ok) {
        await refuse(service, claimed, `text extraction: ${extracted.reason}`);
        return;
      }
      // Never throws: on failure it marks the source failed and logs why.
      await processSource(service, { id: sourceId, projectId }, extracted.text);
    });

    const body: FinalizeUploadResponse = { source: await readOwnSource(owner, sourceId) };
    return Response.json(body);
  } catch (cause) {
    return internalError("finalize upload failed", cause);
  }
}
