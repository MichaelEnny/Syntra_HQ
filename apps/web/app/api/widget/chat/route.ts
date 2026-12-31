import {
  API_ERROR_STATUS,
  PLAN_LIMITS,
  postChatBodySchema,
  type ApiError,
  type ApiErrorCode,
  type PostChatResponse,
} from "@repo/shared";
import { protectChat } from "../../../../lib/arcjet/protect";
import { answer } from "../../../../lib/chat/answer";
import { createServiceClient } from "../../../../lib/supabase/service";
import { toPlan } from "../../../../lib/widget/config";

/** Any site may call it: the widget runs on customers' pages. No credentials. */
export const CHAT_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
} as const;

/** The reply when the model (or the search before it) fails after the message was counted. */
export const MODEL_ERROR_REPLY =
  "Sorry, I couldn't answer that just now. Please try again in a moment.";

const headers = { ...CHAT_CORS_HEADERS, "Cache-Control": "no-store" };

function errorResponse(code: ApiErrorCode, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status: API_ERROR_STATUS[code], headers });
}

/** Logs what failed without the visitor's message: only the step and the error's name and text from our own code or the database. */
function logFailure(step: string, cause: unknown) {
  console.error(`widget chat ${step} failed:`, cause instanceof Error ? `${cause.name}: ${cause.message}` : "unknown error");
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/**
 * POST /api/widget/chat: a visitor's message in, a reply from the project's own
 * knowledge out (docs/project.md §6.6). Steps in order: validate the shape, protect
 * (Arcjet), look up the project and conversation, count, answer, save.
 *
 * TODO(Phase 4): PostHog AI trace (model, tokens, cost, latency, project ID) and the
 * message_blocked event when Arcjet denies (reason: rate limit or injection).
 */
export async function POST(request: Request): Promise<Response> {
  // The shape comes first: Arcjet needs a valid key and message to count and scan. An
  // invalid body touches neither the database nor OpenAI.
  const body = postChatBodySchema.safeParse(await readJson(request));
  if (!body.success) {
    return errorResponse("invalid_input", "Send a key, a visitor ID and a message of 1 to 1,000 characters.");
  }
  const { key, visitorId, conversationId, message } = body.data;

  // 1. Protect. A denied message never reaches OpenAI and isn't counted.
  const protection = await protectChat(request, key, message);
  if (!protection.allowed) {
    return protection.reason === "rate_limited"
      ? errorResponse("rate_limited", "Too many messages. Try again in a minute.")
      : errorResponse("message_blocked", "This message can't be answered. Please rephrase it.");
  }

  try {
    const service = createServiceClient();

    // 2. The project, from the public key only, with its owner's plan.
    const { data: project, error: projectError } = await service
      .from("projects")
      .select("id, accounts(plan)")
      .eq("public_key", key)
      .maybeSingle();
    if (projectError) throw projectError;
    if (!project) return errorResponse("not_found", "No widget for this key.");

    // A given conversation must be this project's; otherwise 404 and nothing is counted.
    if (conversationId) {
      const { data: conversation, error } = await service
        .from("conversations")
        .select("id")
        .eq("id", conversationId)
        .eq("project_id", project.id)
        .maybeSingle();
      if (error) throw error;
      if (!conversation) return errorResponse("not_found", "No such conversation.");
    }

    // 3. Count before any OpenAI call. The plan comes from the database.
    const limit = PLAN_LIMITS[toPlan(project.accounts?.plan)].messagesPerMonth;
    const { data: counted, error: countError } = await service.rpc("consume_message", {
      p_project_id: project.id,
      p_message_limit: limit,
    });
    if (countError) throw countError;
    const status = counted?.[0]?.status;
    if (status === "limit_reached") {
      return errorResponse("quota_reached", "This site's chat has reached its monthly limit. Please try again later.");
    }
    if (status !== "ok") return errorResponse("not_found", "No widget for this key.");

    // 4. Answer. Once counted, a failure gets a friendly reply; the message isn't refunded.
    let reply: string;
    try {
      reply = (await answer({ service, projectId: project.id, conversationId: conversationId ?? null, question: message })).text;
    } catch (cause) {
      logFailure("answer", cause);
      reply = MODEL_ERROR_REPLY;
    }

    // 5. Save both messages; the first message creates the conversation.
    const { data: saved, error: saveError } = await service.rpc("save_chat_turn", {
      p_project_id: project.id,
      p_visitor_id: visitorId,
      p_visitor_message: message,
      p_bot_reply: reply,
      ...(conversationId ? { p_conversation_id: conversationId } : {}),
    });
    if (saveError) throw saveError;
    const turn = saved?.[0];
    if (turn?.status !== "ok" || !turn.conversation_id) {
      return errorResponse("not_found", "No such conversation.");
    }

    // 6. Respond.
    const response: PostChatResponse = { conversationId: turn.conversation_id, reply };
    return Response.json(response, { headers });
  } catch (cause) {
    logFailure("request", cause);
    return errorResponse("internal_error", "Something went wrong. Try again.");
  }
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CHAT_CORS_HEADERS });
}
