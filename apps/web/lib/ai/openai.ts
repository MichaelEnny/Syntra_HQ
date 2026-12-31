import "server-only";
import OpenAI from "openai";
import { requireEnv } from "../supabase/env";

/**
 * The one place the app talks to OpenAI. Everything else calls `embedTexts` and
 * `chat`, and tests pass a fake client so they never reach the network.
 */

/** §3: one embedding model, 1536 dimensions, matching `chunks.embedding vector(1536)`. */
export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * The low-cost chat model. OpenAI's newest efficient tier is "Luna" (it replaced the
 * "mini" naming): https://developers.openai.com/api/docs/models/gpt-6-luna
 */
export const CHAT_MODEL = "gpt-6-luna";
/** Answers come from the given chunks, so no extended reasoning: lowest latency and cost. */
export const CHAT_REASONING_EFFORT = "none";
export const CHAT_MAX_OUTPUT_TOKENS = 800;
export const CHAT_TIMEOUT_MS = 20_000;

/** OpenAI's caps per embeddings request: 2,048 inputs and 300,000 tokens. */
export const EMBEDDING_MAX_INPUTS = 2048;
/**
 * The token cap, kept with a character budget instead of a tokenizer: a token is at
 * least one character for almost all text, so 300,000 characters stays under it.
 */
export const EMBEDDING_MAX_CHARS = 300_000;
export const EMBEDDING_TIMEOUT_MS = 30_000;

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface ChatResult {
  text: string;
  usage: ChatUsage;
}

interface RequestOptions {
  timeout?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}

/** The parts of the OpenAI SDK client this file uses. The real client fits it. */
export interface AiClient {
  embeddings: {
    create(
      params: { model: string; input: string[]; dimensions: number; encoding_format: "float" },
      options?: RequestOptions,
    ): PromiseLike<{ data: { index: number; embedding: number[] }[] }>;
  };
  chat: {
    completions: {
      create(
        params: {
          model: string;
          messages: ChatMessage[];
          reasoning_effort: typeof CHAT_REASONING_EFFORT;
          max_completion_tokens: number;
          stream?: false;
        },
        options?: RequestOptions,
      ): PromiseLike<{
        choices: { message: { content: string | null } }[];
        usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | undefined;
      }>;
    };
  };
}

/** A real client. Reads OPENAI_API_KEY now, at call time, and names it if missing. */
export function createOpenAIClient(): AiClient {
  return new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY", process.env.OPENAI_API_KEY) });
}

/** Splits texts into requests within OpenAI's input and token caps, in order. */
export function embeddingBatches(texts: readonly string[]): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let chars = 0;
  for (const text of texts) {
    if (text.length > EMBEDDING_MAX_CHARS) {
      throw new Error(`A text to embed is longer than ${EMBEDDING_MAX_CHARS} characters.`);
    }
    if (batch.length === EMBEDDING_MAX_INPUTS || chars + text.length > EMBEDDING_MAX_CHARS) {
      batches.push(batch);
      batch = [];
      chars = 0;
    }
    batch.push(text);
    chars += text.length;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/**
 * One 1536-number vector per text, in the same order. Batched within OpenAI's caps.
 * Throws if a text is blank, or if OpenAI returns the wrong count or a wrong-length vector.
 */
export async function embedTexts(
  texts: readonly string[],
  client: AiClient = createOpenAIClient(),
): Promise<number[][]> {
  if (texts.some((text) => text.trim() === "")) throw new Error("Can't embed an empty text.");

  const vectors: number[][] = [];
  for (const input of embeddingBatches(texts)) {
    const { data } = await client.embeddings.create(
      { model: EMBEDDING_MODEL, input, dimensions: EMBEDDING_DIMENSIONS, encoding_format: "float" },
      { timeout: EMBEDDING_TIMEOUT_MS, maxRetries: 2 },
    );
    if (data.length !== input.length) {
      throw new Error(`OpenAI returned ${data.length} embeddings for ${input.length} texts.`);
    }
    // `index` is each input's position in the request; don't trust the array order.
    const ordered = [...data].sort((a, b) => a.index - b.index);
    ordered.forEach((item, i) => {
      if (item.index !== i) throw new Error("OpenAI returned embeddings with missing or repeated indexes.");
      if (item.embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `OpenAI returned an embedding with ${item.embedding.length} dimensions; expected ${EMBEDDING_DIMENSIONS}.`,
        );
      }
      vectors.push(item.embedding);
    });
  }
  return vectors;
}

/**
 * One chat reply with its token usage. Times out after CHAT_TIMEOUT_MS with no retry,
 * so a visitor waits at most that long. Throws on a timeout or an empty reply.
 */
export async function chat(
  messages: readonly ChatMessage[],
  client: AiClient = createOpenAIClient(),
  options: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<ChatResult> {
  const completion = await client.chat.completions.create(
    {
      model: CHAT_MODEL,
      messages: [...messages],
      reasoning_effort: CHAT_REASONING_EFFORT,
      max_completion_tokens: CHAT_MAX_OUTPUT_TOKENS,
      stream: false,
    },
    { timeout: options.timeoutMs ?? CHAT_TIMEOUT_MS, maxRetries: 0, signal: options.signal },
  );
  const text = completion.choices[0]?.message.content?.trim();
  if (!text) throw new Error("OpenAI returned an empty reply.");
  const usage = completion.usage;
  return {
    text,
    usage: {
      inputTokens: usage?.prompt_tokens ?? 0,
      outputTokens: usage?.completion_tokens ?? 0,
      totalTokens: usage?.total_tokens ?? 0,
    },
  };
}
