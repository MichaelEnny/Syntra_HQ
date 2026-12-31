import "server-only";
import type { Database } from "@repo/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { chat, createOpenAIClient, embedTexts, type AiClient, type ChatUsage } from "../ai/openai";
import { I_DONT_KNOW_ANSWER, buildMessages, type ContextChunk, type HistoryMessage } from "./prompt";

type ServiceClient = SupabaseClient<Database>;

/** The last 3 exchanges: enough for follow-up questions (product owner's choice). */
export const HISTORY_MESSAGES = 6;

/**
 * The project's chunks closest to the question: the top 5 from `ready` sources in this
 * project only. `match_chunks` scopes the search to `projectId`, so another project's
 * chunks never come back, however close they are.
 */
export async function retrieve(
  service: ServiceClient,
  projectId: string,
  question: string,
  ai: AiClient = createOpenAIClient(),
): Promise<ContextChunk[]> {
  const [embedding] = await embedTexts([question], ai);
  if (!embedding) throw new Error("No embedding for the question.");
  const { data, error } = await service.rpc("match_chunks", {
    p_project_id: projectId,
    p_query_embedding: JSON.stringify(embedding),
  });
  if (error) throw new Error(`match_chunks failed: ${error.message}`);
  return (data ?? []).map((row) => ({ id: row.id, content: row.content }));
}

/**
 * The conversation's last 6 messages, oldest first, each question before its reply. The caller has already checked that
 * the conversation belongs to the project.
 */
export async function history(service: ServiceClient, conversationId: string): Promise<HistoryMessage[]> {
  const { data, error } = await service
    .from("messages")
    .select("role, body")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    // A question and its reply are saved back to back and can share a timestamp on a
    // coarse clock. Then the reply ('bot') sorts first here, so after the reverse the
    // question comes first. `id` only makes the order total.
    .order("role", { ascending: true })
    .order("id", { ascending: false })
    .limit(HISTORY_MESSAGES);
  if (error) throw new Error(`Could not read the history: ${error.message}`);
  return (data ?? [])
    .filter((m): m is HistoryMessage => m.role === "visitor" || m.role === "bot")
    .reverse();
}

export interface AnswerResult {
  text: string;
  /** Zero when the model wasn't called. */
  usage: ChatUsage;
  /** False when there was nothing to answer from, so the model was skipped. */
  modelCalled: boolean;
  chunkCount: number;
}

const NO_USAGE: ChatUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };

/**
 * A visitor's question answered from the project's own chunks. With no chunks, the
 * model is skipped and the reply is `I_DONT_KNOW_ANSWER`.
 */
export async function answer(input: {
  service: ServiceClient;
  projectId: string;
  /** Null for the first message of a new conversation. */
  conversationId: string | null;
  question: string;
  ai?: AiClient;
}): Promise<AnswerResult> {
  const ai = input.ai ?? createOpenAIClient();
  const chunks = await retrieve(input.service, input.projectId, input.question, ai);
  if (chunks.length === 0) {
    return { text: I_DONT_KNOW_ANSWER, usage: NO_USAGE, modelCalled: false, chunkCount: 0 };
  }
  const past = input.conversationId ? await history(input.service, input.conversationId) : [];
  const { text, usage } = await chat(buildMessages(chunks, past, input.question), ai);
  return { text, usage, modelCalled: true, chunkCount: chunks.length };
}
