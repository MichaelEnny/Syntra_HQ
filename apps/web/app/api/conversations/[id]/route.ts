import { getConversationParamsSchema, type GetConversationResponse } from "@repo/shared";
import { getConversation } from "../../../../lib/conversations/conversations";
import { errorResponse, internalError, unauthorized } from "../../../../lib/projects/http";
import { currentUserId } from "../../../../lib/projects/session";
import { createOwnerClient } from "../../../../lib/supabase/owner";

interface Context {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/conversations/:id: one of the caller's conversations with every
 * message, oldest first. The owner client, so RLS hides other owners' threads:
 * missing and not theirs both get 404.
 */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  if (!(await currentUserId())) return unauthorized();

  const path = getConversationParamsSchema.safeParse(await params);
  if (!path.success) return errorResponse("invalid_input", "The conversation id is not valid.");

  try {
    const thread = await getConversation(createOwnerClient(), path.data.id);
    if (!thread) return errorResponse("not_found", "No such conversation.");
    const body: GetConversationResponse = thread;
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    return internalError("get conversation failed", cause);
  }
}
