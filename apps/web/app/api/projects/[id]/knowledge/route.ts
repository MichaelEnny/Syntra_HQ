import {
  KNOWLEDGE_SOURCE_STATUSES,
  KNOWLEDGE_SOURCE_TYPES,
  MAX_KNOWLEDGE_TEXT_CHARS,
  MAX_KNOWLEDGE_TITLE_CHARS,
  PLAN_LIMITS,
  addKnowledgeTextBodySchema,
  addKnowledgeTextParamsSchema,
  type AddKnowledgeTextResponse,
  type KnowledgeSource,
} from "@repo/shared";
import { after } from "next/server";
import { ensureAccount, readPlan } from "../../../../../lib/accounts/accounts";
import { processSource } from "../../../../../lib/knowledge/process";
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

// Processing (embedding) runs after the response, in after(). 300 s is the Hobby
// plan's maximum; processSource stops starting new work at 240 s.
export const maxDuration = 300;

interface Context {
  params: Promise<{ id: string }>;
}

interface SourceRow {
  id: string;
  project_id: string;
  title: string;
  type: string;
  status: string;
  created_at: string;
}

function toKnowledgeSource(row: SourceRow): KnowledgeSource {
  const type = KNOWLEDGE_SOURCE_TYPES.find((t) => t === row.type);
  const status = KNOWLEDGE_SOURCE_STATUSES.find((s) => s === row.status);
  if (!type || !status) throw new Error(`knowledge source ${row.id} has an unknown type or status`);
  return { id: row.id, projectId: row.project_id, title: row.title, type, status, createdAt: row.created_at };
}

/**
 * POST /api/projects/:id/knowledge: adds pasted text with a title to the caller's
 * project, within the plan's source limit. Answers 201 with the source as
 * `processing`, then chunks and embeds it after the response.
 */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const path = addKnowledgeTextParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");
  const projectId = path.data.id;

  try {
    const owner = createOwnerClient();
    // RLS: another owner's project reads as missing, so it's a 404 too.
    if (!(await getOwnedProject(owner, projectId))) return notFound();

    const input = addKnowledgeTextBodySchema.safeParse(await readJson(request));
    if (!input.success) {
      return errorResponse(
        "invalid_input",
        `Send a title of 1 to ${MAX_KNOWLEDGE_TITLE_CHARS} characters and text of 1 to ${MAX_KNOWLEDGE_TEXT_CHARS} characters.`,
      );
    }
    // Postgres text can't hold NUL characters; nothing else is changed.
    const text = input.data.text.replace(/\u0000/g, "");

    // The plan comes from the database, never from the request.
    const service = createServiceClient();
    await ensureAccount(service, userId);
    const plan = await readPlan(owner);
    const limit = PLAN_LIMITS[plan].knowledgeSources;

    // Service client, now that ownership is checked. Pasted text has no file.
    const { data, error } = await service.rpc("reserve_knowledge_source", {
      p_project_id: projectId,
      p_title: input.data.title,
      p_type: "text",
      // The generated types mark every function argument non-null; SQL takes null here.
      p_storage_key: null as unknown as string,
      p_source_limit: limit,
    });
    if (error) throw new Error(`reserve_knowledge_source failed: ${error.message}`);
    const result = data[0];
    if (!result) throw new Error("reserve_knowledge_source returned no row");
    // The project was deleted since the ownership check.
    if (result.status === "not_found") return notFound();
    if (result.status === "limit_reached") {
      return errorResponse(
        "plan_limit_reached",
        `Your plan allows ${limit} knowledge source${limit === 1 ? "" : "s"} per project. Upgrade or delete one to add another.`,
      );
    }
    if (result.status !== "ok") throw new Error(`reserve_knowledge_source returned ${result.status}`);
    const sourceId = result.source_id;

    // Read back through the owner client: RLS lets an owner read their own sources.
    const row = await owner
      .from("knowledge_sources")
      .select("id, project_id, title, type, status, created_at")
      .eq("id", sourceId)
      .maybeSingle();
    if (row.error) throw new Error(`read source failed: ${row.error.message}`);
    if (!row.data) throw new Error(`reserved source ${sourceId} is not readable`);

    after(async () => {
      // processSource never throws: on failure it marks the source failed and logs why.
      await processSource(service, { id: sourceId, projectId }, text);
    });

    const body: AddKnowledgeTextResponse = { source: toKnowledgeSource(row.data) };
    return Response.json(body, { status: 201 });
  } catch (cause) {
    return internalError("add knowledge text failed", cause);
  }
}
