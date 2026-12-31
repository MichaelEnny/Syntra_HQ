import "server-only";
import type { Database } from "@repo/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { embedTexts } from "../ai/openai";
import { chunkText, MAX_CHUNKS_PER_SOURCE } from "./chunk";

type Client = SupabaseClient<Database>;

/**
 * Chunks embedded and saved per round. Each round is one embedTexts call and one
 * insert (about 100 × 1536 numbers, ~3 MB of JSON), so a long source shows
 * progress in steps and never holds every vector in memory at once.
 */
export const EMBED_BATCH_SIZE = 100;
/**
 * Processing stops starting new rounds after this long. Routes run it with
 * `after()` and `maxDuration = 300` (the Hobby plan's maximum), so this leaves
 * a minute for the round in flight and the cleanup.
 */
export const PROCESS_TIME_BUDGET_MS = 240_000;

export type ProcessFailure = "empty" | "too_long" | "embedding_failed" | "save_failed" | "timed_out";
export type ProcessResult = { ok: true; chunkCount: number } | { ok: false; reason: ProcessFailure };

export interface SourceRef {
  id: string;
  projectId: string;
}

export interface ProcessOptions {
  /** Defaults to embedTexts with the real OpenAI client. Tests pass a fake. */
  embed?: (texts: string[]) => Promise<number[][]>;
  /** Milliseconds; defaults to Date.now. */
  now?: () => number;
  budgetMs?: number;
}

class ProcessError extends Error {
  constructor(
    readonly reason: ProcessFailure,
    readonly detail?: string,
  ) {
    super(reason);
  }
}

/** pgvector's text form. */
const toVector = (values: number[]) => `[${values.join(",")}]`;

/** For the log only: the error's kind and message, never the source text. */
function describe(error: unknown): string {
  if (error instanceof ProcessError) return error.detail ?? error.reason;
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return typeof error;
}

async function failSource(service: Client, source: SourceRef, reason: ProcessFailure, error: unknown) {
  // Remove anything a partial run saved, then mark the source failed. Both run even
  // if one errors; match_chunks reads only `ready` sources, so partial chunks are
  // never searched in between.
  const deleted = await service.from("knowledge_chunks").delete().eq("source_id", source.id);
  const marked = await service
    .from("knowledge_sources")
    .update({ status: "failed" })
    .eq("id", source.id)
    .eq("project_id", source.projectId);
  console.error("Knowledge processing failed", {
    sourceId: source.id,
    projectId: source.projectId,
    reason,
    cause: describe(error),
    ...(deleted.error && { cleanupError: deleted.error.message }),
    ...(marked.error && { statusError: marked.error.message }),
  });
}

/**
 * Turns a source's text into searchable chunks: chunk → embed (in rounds of
 * EMBED_BATCH_SIZE) → insert into knowledge_chunks → mark the source `ready`.
 * Takes the service client: the caller has already checked ownership and claimed
 * the source. On any failure the source's chunks are deleted, it's marked `failed`,
 * and the reason is logged (never the text). Never throws.
 */
export async function processSource(
  service: Client,
  source: SourceRef,
  text: string,
  options: ProcessOptions = {},
): Promise<ProcessResult> {
  const embed = options.embed ?? ((texts: string[]) => embedTexts(texts));
  const now = options.now ?? Date.now;
  const budgetMs = options.budgetMs ?? PROCESS_TIME_BUDGET_MS;
  const started = now();

  try {
    const chunks = chunkText(text);
    if (chunks.length === 0) throw new ProcessError("empty");
    if (chunks.length > MAX_CHUNKS_PER_SOURCE) {
      throw new ProcessError("too_long", `${chunks.length} chunks; the cap is ${MAX_CHUNKS_PER_SOURCE}`);
    }

    // Start clean, so a source is never left with chunks from an earlier attempt.
    const cleared = await service.from("knowledge_chunks").delete().eq("source_id", source.id);
    if (cleared.error) throw new ProcessError("save_failed", cleared.error.message);

    for (let start = 0; start < chunks.length; start += EMBED_BATCH_SIZE) {
      if (now() - started > budgetMs) {
        throw new ProcessError("timed_out", `stopped after ${start} of ${chunks.length} chunks`);
      }
      const batch = chunks.slice(start, start + EMBED_BATCH_SIZE);

      let vectors: number[][];
      try {
        vectors = await embed(batch);
      } catch (error) {
        throw new ProcessError("embedding_failed", describe(error));
      }
      if (vectors.length !== batch.length) {
        throw new ProcessError("embedding_failed", `${vectors.length} vectors for ${batch.length} chunks`);
      }

      const inserted = await service.from("knowledge_chunks").insert(
        batch.map((content, i) => ({
          project_id: source.projectId,
          source_id: source.id,
          content,
          embedding: toVector(vectors[i]!),
        })),
      );
      if (inserted.error) throw new ProcessError("save_failed", inserted.error.message);
    }

    const marked = await service
      .from("knowledge_sources")
      .update({ status: "ready" })
      .eq("id", source.id)
      .eq("project_id", source.projectId);
    if (marked.error) throw new ProcessError("save_failed", marked.error.message);

    return { ok: true, chunkCount: chunks.length };
  } catch (error) {
    const reason = error instanceof ProcessError ? error.reason : "save_failed";
    await failSource(service, source, reason, error).catch((cleanupError: unknown) =>
      console.error("Knowledge cleanup failed", { sourceId: source.id, cause: describe(cleanupError) }),
    );
    return { ok: false, reason };
  }
}
