import { listConversationsParamsSchema, listConversationsQuerySchema, type ListConversationsResponse } from "@repo/shared";
import { decodeCursor, listConversations } from "../../../../../lib/conversations/conversations";
import { errorResponse, internalError, notFound, unauthorized } from "../../../../../lib/projects/http";
import { getOwnedProject } from "../../../../../lib/projects/projects";
import { currentUserId } from "../../../../../lib/projects/session";
import { createOwnerClient } from "../../../../../lib/supabase/owner";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/projects/:id/conversations[?cursor=…]: one page of the caller's
 * project's conversations, newest first. Owner reads only: the owner client, so
 * RLS scopes every row (docs/project.md §9).
 */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();

  const path = listConversationsParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The project id is not valid.");

  const query = listConversationsQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  const cursor = query.success && query.data.cursor !== undefined ? decodeCursor(query.data.cursor) : null;
  if (!query.success || (query.data.cursor !== undefined && !cursor)) {
    return errorResponse("invalid_input", "The cursor is not valid. Start again from the first page.");
  }

  try {
    const owner = createOwnerClient();
    if (!(await getOwnedProject(owner, path.data.id))) return notFound();
    const body: ListConversationsResponse = await listConversations(owner, path.data.id, cursor);
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    return internalError("list conversations failed", cause);
  }
}
