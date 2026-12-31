import type { Database } from "@repo/db";
import { createSupabasePglite, type SupabasePglite } from "@repo/db/supabase-pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import type { AiClient } from "../ai/openai";

vi.mock("server-only", () => ({}));

const { EMBEDDING_DIMENSIONS } = await import("../ai/openai");
const { HISTORY_MESSAGES, answer, history, retrieve } = await import("./answer");
const { I_DONT_KNOW_ANSWER } = await import("./prompt");

type ServiceClient = SupabaseClient<Database>;

const OWNER = "user_a";
const OTHER_OWNER = "user_b";
const PROJECT = "00000000-0000-4000-8000-000000000001";
const OTHER_PROJECT = "00000000-0000-4000-8000-000000000002";
const EMPTY_PROJECT = "00000000-0000-4000-8000-000000000003";

/** A vector of zeros, except at the given positions. */
function vec(values: Record<number, number>): number[] {
  const v = Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  for (const [i, x] of Object.entries(values)) v[Number(i)] = x;
  return v;
}
const QUESTION_VECTOR = vec({ 0: 1 });

/** A fake OpenAI client: every text embeds to the question vector; chat replies "Answer.". */
function fakeAi() {
  const embedCalls: string[][] = [];
  const chatCalls: { role: string; content: string }[][] = [];
  const ai: AiClient = {
    embeddings: {
      create: async (params) => {
        embedCalls.push(params.input);
        return { data: params.input.map((_, index) => ({ index, embedding: QUESTION_VECTOR })) };
      },
    },
    chat: {
      completions: {
        create: async (params) => {
          chatCalls.push(params.messages);
          return {
            choices: [{ message: { content: "Answer." } }],
            usage: { prompt_tokens: 100, completion_tokens: 5, total_tokens: 105 },
          };
        },
      },
    },
  };
  return { ai, embedCalls, chatCalls };
}

let db: SupabasePglite;

/**
 * The two calls `answer.ts` makes, run as `service_role` on pglite with the real
 * migrations. The request test below checks supabase-js sends these same calls.
 */
function pgliteService(): ServiceClient {
  const fake = {
    rpc: async (name: string, args: { p_project_id: string; p_query_embedding: string }) => {
      if (name !== "match_chunks") throw new Error(`unexpected rpc ${name}`);
      const { rows } = await db.queryAs("service_role", null, "select id, source_id, content, distance from public.match_chunks($1, $2)", [
        args.p_project_id,
        args.p_query_embedding,
      ]);
      return { data: rows, error: null };
    },
    from: (table: string) => {
      if (table !== "messages") throw new Error(`unexpected table ${table}`);
      let conversationId = "";
      let limit = 1000;
      const chain = {
        select: () => chain,
        eq: (_column: string, value: string) => ((conversationId = value), chain),
        order: () => chain,
        limit: async (n: number) => {
          limit = n;
          const { rows } = await db.queryAs(
            "service_role",
            null,
            "select role, body from public.messages where conversation_id = $1 order by created_at desc, role asc, id desc limit $2",
            [conversationId, limit],
          );
          return { data: rows, error: null };
        },
      };
      return chain;
    },
  };
  return fake as unknown as ServiceClient;
}

async function addSource(project: string, status: string, chunks: { content: string; embedding: number[] }[]) {
  const { rows } = await db.admin.query<{ id: string }>(
    "insert into knowledge_sources (project_id, title, type, status) values ($1, 'Doc', 'text', $2) returning id",
    [project, status],
  );
  for (const chunk of chunks) {
    await db.admin.query(
      "insert into knowledge_chunks (project_id, source_id, content, embedding) values ($1, $2, $3, $4)",
      [project, rows[0]!.id, chunk.content, JSON.stringify(chunk.embedding)],
    );
  }
}

beforeAll(async () => {
  db = await createSupabasePglite();
  await db.admin.exec(`
    insert into accounts (clerk_user_id) values ('${OWNER}'), ('${OTHER_OWNER}');
    insert into projects (id, owner_id, name, public_key) values
      ('${PROJECT}', '${OWNER}', 'Bakery', 'pk_bakery'),
      ('${OTHER_PROJECT}', '${OTHER_OWNER}', 'Rival', 'pk_rival'),
      ('${EMPTY_PROJECT}', '${OWNER}', 'Empty', 'pk_empty');
  `);
  // Mine: 6 ready chunks, each a little further from the question than the last.
  await addSource(
    PROJECT,
    "ready",
    [1, 2, 3, 4, 5, 6].map((j) => ({ content: `mine ${j}`, embedding: vec({ 0: 1, [1000 + j]: 0.5 + j / 10 }) })),
  );
  // Mine, not ready yet: exactly on the question. Never returned.
  await addSource(PROJECT, "processing", [{ content: "mine processing", embedding: QUESTION_VECTOR }]);
  // Theirs: closer to the question than any of mine.
  await addSource(
    OTHER_PROJECT,
    "ready",
    Array.from({ length: 20 }, (_, k) => ({ content: `theirs ${k}`, embedding: vec({ 0: 1, [1 + k]: 0.001 }) })),
  );
}, 60_000);
afterAll(async () => db?.close());

const fetchSpy = vi.fn(async () => {
  throw new Error("Tests must not make network calls.");
});
beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe("retrieve", () => {
  test("returns only this project's 5 closest ready chunks, even with closer chunks elsewhere", async () => {
    const { ai, embedCalls } = fakeAi();
    const chunks = await retrieve(pgliteService(), PROJECT, "When do you open?", ai);
    expect(chunks.map((c) => c.content)).toEqual(["mine 1", "mine 2", "mine 3", "mine 4", "mine 5"]);
    expect(embedCalls).toEqual([["When do you open?"]]);
  });

  test("the other project gets only its own chunks", async () => {
    const chunks = await retrieve(pgliteService(), OTHER_PROJECT, "q", fakeAi().ai);
    expect(chunks).toHaveLength(5);
    expect(chunks.every((c) => c.content.startsWith("theirs"))).toBe(true);
  });

  test("a project with no ready chunks gets none", async () => {
    expect(await retrieve(pgliteService(), EMPTY_PROJECT, "q", fakeAi().ai)).toEqual([]);
  });
});

/** Adds a message `seconds` after a fixed start time. */
const addMessage = (conversation: string, role: "visitor" | "bot", body: string, seconds: number) =>
  db.admin.query(
    "insert into messages (conversation_id, role, body, created_at) values ($1, $2, $3, timestamptz '2026-12-01 10:00:00+00' + make_interval(secs => $4))",
    [conversation, role, body, seconds],
  );
const newConversation = async () =>
  (
    await db.admin.query<{ id: string }>(
      "insert into conversations (project_id, visitor_id) values ($1, gen_random_uuid()) returning id",
      [PROJECT],
    )
  ).rows[0]!.id;

describe("history", () => {
  let conversation: string;
  beforeAll(async () => {
    conversation = await newConversation();
    // 5 exchanges: q1/a1 … q5/a5, one second apart. Explicit times: inserts in a row
    // can share a clock_timestamp(), which made the order random in CI.
    for (let i = 1; i <= 5; i++) {
      await addMessage(conversation, "visitor", `q${i}`, 2 * i);
      await addMessage(conversation, "bot", `a${i}`, 2 * i + 1);
    }
  });

  test("returns the last 3 exchanges (6 messages), oldest first", async () => {
    const past = await history(pgliteService(), conversation);
    expect(HISTORY_MESSAGES).toBe(6);
    expect(past).toEqual([
      { role: "visitor", body: "q3" },
      { role: "bot", body: "a3" },
      { role: "visitor", body: "q4" },
      { role: "bot", body: "a4" },
      { role: "visitor", body: "q5" },
      { role: "bot", body: "a5" },
    ]);
  });

  test("a short conversation returns what it has", async () => {
    const id = await newConversation();
    await addMessage(id, "visitor", "only", 0);
    expect(await history(pgliteService(), id)).toEqual([{ role: "visitor", body: "only" }]);
  });

  test("a question and its reply with the same timestamp: the question still comes first", async () => {
    // Repeat with fresh random IDs: the old id-only tie-break got this wrong about half the time.
    for (let run = 0; run < 20; run++) {
      const id = await newConversation();
      for (let i = 1; i <= 4; i++) {
        await addMessage(id, "bot", `a${i}`, i);
        await addMessage(id, "visitor", `q${i}`, i);
      }
      expect((await history(pgliteService(), id)).map((m) => m.body)).toEqual(["q2", "a2", "q3", "a3", "q4", "a4"]);
    }
  });
});

describe("answer", () => {
  test("no chunks: the fixed I-don't-know answer, and no chat call", async () => {
    const { ai, chatCalls } = fakeAi();
    const result = await answer({ service: pgliteService(), projectId: EMPTY_PROJECT, conversationId: null, question: "Hours?", ai });
    expect(result).toEqual({
      text: I_DONT_KNOW_ANSWER,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      modelCalled: false,
      chunkCount: 0,
    });
    expect(chatCalls).toHaveLength(0);
  });

  test("with chunks: calls the model with this project's chunks and returns its text and usage", async () => {
    const { ai, chatCalls } = fakeAi();
    const result = await answer({ service: pgliteService(), projectId: PROJECT, conversationId: null, question: "Hours?", ai });
    expect(result).toEqual({
      text: "Answer.",
      usage: { inputTokens: 100, outputTokens: 5, totalTokens: 105 },
      modelCalled: true,
      chunkCount: 5,
    });
    expect(chatCalls).toHaveLength(1);
    const user = chatCalls[0]![1]!.content;
    expect(user).toContain("mine 1");
    expect(user).not.toContain("theirs");
    expect(user).not.toContain("mine processing");
  });
});

describe("requests supabase-js sends", () => {
  function recording() {
    const calls: { method: string; url: URL; body: unknown }[] = [];
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url: new URL(String(input)), body: init?.body ? JSON.parse(String(init.body)) : null });
      return Response.json([]);
    });
    const client = createClient<Database>("https://dev.supabase.test", "sb_secret_test", {
      global: { fetch },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return { client, calls };
  }

  test("retrieve: POST rpc/match_chunks with the project ID and the question's embedding", async () => {
    const { client, calls } = recording();
    await retrieve(client, PROJECT, "q", fakeAi().ai);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.url.pathname).toBe("/rest/v1/rpc/match_chunks");
    const body = calls[0]!.body as { p_project_id: string; p_query_embedding: string };
    expect(body.p_project_id).toBe(PROJECT);
    expect(JSON.parse(body.p_query_embedding)).toEqual(QUESTION_VECTOR);
  });

  test("history: the newest 6 messages of one conversation", async () => {
    const { client, calls } = recording();
    await history(client, "11111111-1111-4111-8111-111111111111");
    const url = calls[0]!.url;
    expect(url.pathname).toBe("/rest/v1/messages");
    expect(url.searchParams.get("select")).toBe("role,body");
    expect(url.searchParams.get("conversation_id")).toBe("eq.11111111-1111-4111-8111-111111111111");
    expect(url.searchParams.get("order")).toBe("created_at.desc,role.asc,id.desc");
    expect(url.searchParams.get("limit")).toBe("6");
  });
});
