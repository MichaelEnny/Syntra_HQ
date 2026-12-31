import type OpenAI from "openai";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// `server-only` throws outside a React Server Components build. Next.js checks it
// at build time; here it only needs to load.
vi.mock("server-only", () => ({}));

const {
  CHAT_MODEL,
  CHAT_TIMEOUT_MS,
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MAX_CHARS,
  EMBEDDING_MAX_INPUTS,
  EMBEDDING_MODEL,
  chat,
  createOpenAIClient,
  embedTexts,
  embeddingBatches,
} = await import("./openai");
type AiClient = import("./openai").AiClient;

// The real SDK client must fit the interface the helpers take (checked by tsc).
const realClientFits = (client: OpenAI): AiClient => client;
void realClientFits;

/** A vector whose first number says which text it belongs to. */
const vectorFor = (text: string, length = EMBEDDING_DIMENSIONS) => {
  const v = new Array<number>(length).fill(0);
  v[0] = Number(text.replace(/\D/g, "")) || 0;
  return v;
};

type EmbedParams = Parameters<AiClient["embeddings"]["create"]>[0];
type ChatParams = Parameters<AiClient["chat"]["completions"]["create"]>[0];
type Options = Parameters<AiClient["chat"]["completions"]["create"]>[1];

function fakeClient(opts: {
  embed?: (params: EmbedParams) => { index: number; embedding: number[] }[];
  reply?: { content: string | null; usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } };
} = {}) {
  const embedCalls: { params: EmbedParams; options?: Options }[] = [];
  const chatCalls: { params: ChatParams; options?: Options }[] = [];
  const client: AiClient = {
    embeddings: {
      create: async (params, options) => {
        embedCalls.push({ params, options });
        // Default: answer out of order, so the helper has to sort by index.
        const data = opts.embed?.(params) ?? params.input.map((text, index) => ({ index, embedding: vectorFor(text) }));
        return { data: opts.embed ? data : [...data].reverse() };
      },
    },
    chat: {
      completions: {
        create: async (params, options) => {
          chatCalls.push({ params, options });
          const reply = opts.reply ?? {
            content: " Hello there. ",
            usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 },
          };
          return { choices: [{ message: { content: reply.content } }], usage: reply.usage };
        },
      },
    },
  };
  return { client, embedCalls, chatCalls };
}

const fetchSpy = vi.fn(async () => {
  throw new Error("Tests must not make network calls.");
});

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockClear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("createOpenAIClient", () => {
  test("a missing OPENAI_API_KEY throws an error that names it", () => {
    vi.stubEnv("OPENAI_API_KEY", undefined);
    expect(() => createOpenAIClient()).toThrow("Missing environment variable OPENAI_API_KEY.");
  });

  test("an empty OPENAI_API_KEY throws the same error", () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    expect(() => createOpenAIClient()).toThrow("Missing environment variable OPENAI_API_KEY.");
  });

  test("embedTexts and chat with no client and no key fail before any request", async () => {
    vi.stubEnv("OPENAI_API_KEY", undefined);
    await expect(embedTexts(["a"])).rejects.toThrow("OPENAI_API_KEY");
    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow("OPENAI_API_KEY");
  });

  test("the key is read at call time and never shows in the error", () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-test-value");
    expect(() => createOpenAIClient()).not.toThrow();
    vi.stubEnv("OPENAI_API_KEY", "");
    try {
      createOpenAIClient();
    } catch (error) {
      expect(String(error)).not.toContain("sk-test-value");
    }
  });
});

describe("embeddingBatches", () => {
  test("splits at OpenAI's 2,048-input cap, in order", () => {
    const texts = Array.from({ length: EMBEDDING_MAX_INPUTS * 2 + 5 }, (_, i) => `t${i}`);
    const batches = embeddingBatches(texts);
    expect(batches.map((b) => b.length)).toEqual([EMBEDDING_MAX_INPUTS, EMBEDDING_MAX_INPUTS, 5]);
    expect(batches.flat()).toEqual(texts);
  });

  test("splits before a batch passes the character budget", () => {
    const big = "x".repeat(EMBEDDING_MAX_CHARS / 2);
    expect(embeddingBatches([big, big, "small"]).map((b) => b.length)).toEqual([2, 1]);
    expect(embeddingBatches([big, big + "y"]).map((b) => b.length)).toEqual([1, 1]);
  });

  test("a single text over the budget throws", () => {
    expect(() => embeddingBatches(["x".repeat(EMBEDDING_MAX_CHARS + 1)])).toThrow("longer than");
  });
});

describe("embedTexts", () => {
  test("no texts: no request", async () => {
    const { client, embedCalls } = fakeClient();
    expect(await embedTexts([], client)).toEqual([]);
    expect(embedCalls).toHaveLength(0);
  });

  test("batching keeps the order across requests, even when OpenAI answers out of order", async () => {
    const { client, embedCalls } = fakeClient();
    const texts = Array.from({ length: EMBEDDING_MAX_INPUTS + 3 }, (_, i) => `t${i + 1}`);
    const vectors = await embedTexts(texts, client);

    expect(embedCalls).toHaveLength(2);
    expect(embedCalls.map((c) => c.params.input.length)).toEqual([EMBEDDING_MAX_INPUTS, 3]);
    expect(vectors).toHaveLength(texts.length);
    expect(vectors.map((v) => v[0])).toEqual(texts.map((_, i) => i + 1));
    expect(vectors.every((v) => v.length === EMBEDDING_DIMENSIONS)).toBe(true);
  });

  test("asks for the embedding model at 1536 dimensions, with a timeout", async () => {
    const { client, embedCalls } = fakeClient();
    await embedTexts(["t1"], client);
    expect(embedCalls[0]!.params).toEqual({
      model: EMBEDDING_MODEL,
      input: ["t1"],
      dimensions: 1536,
      encoding_format: "float",
    });
    expect(embedCalls[0]!.options?.timeout).toBeGreaterThan(0);
  });

  test("a wrong vector length throws", async () => {
    const { client } = fakeClient({
      embed: (params) => params.input.map((text, index) => ({ index, embedding: vectorFor(text, index === 1 ? 1535 : 1536) })),
    });
    await expect(embedTexts(["t1", "t2"], client)).rejects.toThrow("1535 dimensions; expected 1536");
  });

  test("a wrong number of vectors throws", async () => {
    const { client } = fakeClient({ embed: () => [{ index: 0, embedding: vectorFor("t1") }] });
    await expect(embedTexts(["t1", "t2"], client)).rejects.toThrow("1 embeddings for 2 texts");
  });

  test("repeated indexes throw", async () => {
    const { client } = fakeClient({
      embed: () => [
        { index: 0, embedding: vectorFor("t1") },
        { index: 0, embedding: vectorFor("t2") },
      ],
    });
    await expect(embedTexts(["t1", "t2"], client)).rejects.toThrow("missing or repeated indexes");
  });

  test("a blank text throws before any request", async () => {
    const { client, embedCalls } = fakeClient();
    await expect(embedTexts(["t1", "  "], client)).rejects.toThrow("empty text");
    expect(embedCalls).toHaveLength(0);
  });
});

describe("chat", () => {
  const messages = [
    { role: "system", content: "Answer from the chunks." },
    { role: "user", content: "Hi?" },
  ] as const;

  test("returns the trimmed text and the token usage", async () => {
    const { client } = fakeClient();
    expect(await chat(messages, client)).toEqual({
      text: "Hello there.",
      usage: { inputTokens: 12, outputTokens: 3, totalTokens: 15 },
    });
  });

  test("sends the chat model and messages, with a timeout and no retry", async () => {
    const { client, chatCalls } = fakeClient();
    await chat(messages, client);
    expect(chatCalls[0]!.params).toMatchObject({ model: CHAT_MODEL, messages, stream: false });
    expect(chatCalls[0]!.options).toMatchObject({ timeout: CHAT_TIMEOUT_MS, maxRetries: 0 });
  });

  test("a custom timeout and abort signal are passed through", async () => {
    const { client, chatCalls } = fakeClient();
    const signal = new AbortController().signal;
    await chat(messages, client, { timeoutMs: 5000, signal });
    expect(chatCalls[0]!.options).toMatchObject({ timeout: 5000, signal });
  });

  test("a timeout from the client rejects", async () => {
    const client: AiClient = {
      ...fakeClient().client,
      chat: { completions: { create: async () => Promise.reject(new Error("Request timed out.")) } },
    };
    await expect(chat(messages, client)).rejects.toThrow("Request timed out.");
  });

  test.each([null, "", "   "])("an empty reply (%j) throws", async (content) => {
    const { client } = fakeClient({ reply: { content } });
    await expect(chat(messages, client)).rejects.toThrow("empty reply");
  });

  test("missing usage counts as zero", async () => {
    const { client } = fakeClient({ reply: { content: "ok" } });
    expect((await chat(messages, client)).usage).toEqual({ inputTokens: 0, outputTokens: 0, totalTokens: 0 });
  });
});
