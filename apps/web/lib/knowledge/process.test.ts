import { createSupabasePglite, type SupabasePglite } from "@repo/db/supabase-pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { CHUNK_SIZE, MAX_CHUNKS_PER_SOURCE, chunkText } = await import("./chunk");
const { EMBED_BATCH_SIZE, processSource } = await import("./process");
const { pgliteServiceClient } = await import("./pglite-rest");

const PROJECT = "00000000-0000-4000-8000-000000000001";
const SOURCE = "00000000-0000-4000-8000-0000000000a1";
const OTHER_SOURCE = "00000000-0000-4000-8000-0000000000a2";
const DIMENSIONS = 1536;
const source = { id: SOURCE, projectId: PROJECT };

/** A vector that encodes which text it was made for: [n, 0, 0, …], n = position in the whole run. */
function fakeEmbed() {
  const seen: string[] = [];
  const embed = vi.fn(async (texts: string[]) =>
    texts.map((text) => {
      seen.push(text);
      const v = new Array<number>(DIMENSIONS).fill(0);
      v[0] = seen.length;
      return v;
    }),
  );
  return { embed, seen };
}

/** Text that chunks into exactly `n` chunks (each paragraph fills most of a chunk). */
function textOfChunks(n: number): string {
  const para = (i: number) => `Paragraph ${i}.${" filler".repeat(Math.floor((CHUNK_SIZE - 300) / 7))}`;
  const text = Array.from({ length: n }, (_, i) => para(i)).join("\n\n");
  expect(chunkText(text)).toHaveLength(n);
  return text;
}

let db: SupabasePglite;
let errorLog: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  db = await createSupabasePglite();
}, 60_000);
afterAll(() => db?.close());

beforeEach(async () => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => {
    throw new Error("Tests must not make network calls.");
  });
  await db.admin.exec(`
    truncate public.accounts cascade;
    insert into accounts (clerk_user_id) values ('user_a');
    insert into projects (id, owner_id, name, public_key) values ('${PROJECT}', 'user_a', 'Mine', 'pk_mine');
    insert into knowledge_sources (id, project_id, title, type, storage_key, status) values
      ('${SOURCE}', '${PROJECT}', 'Doc', 'pdf', '${PROJECT}/doc.pdf', 'processing'),
      ('${OTHER_SOURCE}', '${PROJECT}', 'Other', 'text', null, 'ready');
  `);
});
afterEach(() => {
  errorLog.mockRestore();
  vi.unstubAllGlobals();
});

async function state(id = SOURCE) {
  const status = await db.admin.query<{ status: string }>("select status from knowledge_sources where id = $1", [id]);
  const chunks = await db.admin.query<{ content: string; first: number }>(
    `select content, (embedding::real[])[1] as first from knowledge_chunks where source_id = $1
     order by (embedding::real[])[1]`,
    [id],
  );
  return { status: status.rows[0]!.status, chunks: chunks.rows };
}

describe("processSource", () => {
  test("saves every chunk with its own embedding, in order, and marks the source ready", async () => {
    const { client } = pgliteServiceClient(db);
    const { embed, seen } = fakeEmbed();
    const text = textOfChunks(EMBED_BATCH_SIZE + 7); // two embedding rounds

    expect(await processSource(client, source, text, { embed })).toEqual({ ok: true, chunkCount: EMBED_BATCH_SIZE + 7 });

    expect(embed).toHaveBeenCalledTimes(2);
    expect(embed.mock.calls.map(([texts]) => texts.length)).toEqual([EMBED_BATCH_SIZE, 7]);
    const { status, chunks } = await state();
    expect(status).toBe("ready");
    // Chunk n holds the text that was embedded n-th, which is chunkText's n-th chunk.
    expect(chunks.map((c) => c.content)).toEqual(chunkText(text));
    expect(chunks.map((c) => c.content)).toEqual(seen);
    expect(chunks.map((c) => c.first)).toEqual(seen.map((_, i) => i + 1));
  });

  test("chunks get the source's project, and other sources are untouched", async () => {
    const { client } = pgliteServiceClient(db);
    await processSource(client, source, "Refunds within 30 days.", fakeEmbed());
    const { rows } = await db.admin.query("select project_id, source_id from knowledge_chunks");
    expect(rows).toEqual([{ project_id: PROJECT, source_id: SOURCE }]);
    expect((await state(OTHER_SOURCE)).status).toBe("ready");
  });

  test("chunks left from an earlier attempt are replaced, not added to", async () => {
    const { client } = pgliteServiceClient(db);
    await processSource(client, source, textOfChunks(3), fakeEmbed());
    await db.admin.query("update knowledge_sources set status = 'processing' where id = $1", [SOURCE]);
    await processSource(client, source, textOfChunks(2), fakeEmbed());
    expect((await state()).chunks).toHaveLength(2);
  });

  test("an embedding failure halfway leaves the source failed with zero chunks", async () => {
    const { client } = pgliteServiceClient(db);
    const { embed } = fakeEmbed();
    let rounds = 0;
    const flaky = vi.fn(async (texts: string[]) => {
      if (++rounds === 2) throw new Error("Request timed out.");
      return embed(texts);
    });

    const result = await processSource(client, source, textOfChunks(EMBED_BATCH_SIZE + 5), { embed: flaky });

    expect(result).toEqual({ ok: false, reason: "embedding_failed" });
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test("a save failure after some chunks are in leaves the source failed with zero chunks", async () => {
    // Call 1 clears old chunks, call 2 inserts round one, call 3 (round two's insert) fails.
    const { client } = pgliteServiceClient(db, ({ call }) => call === 3);
    const result = await processSource(client, source, textOfChunks(EMBED_BATCH_SIZE + 5), fakeEmbed());
    expect(result).toEqual({ ok: false, reason: "save_failed" });
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test("failing to mark the source ready also cleans up", async () => {
    const { client } = pgliteServiceClient(db, ({ method, table }) => method === "PATCH" && table === "knowledge_sources" && !failedOnce++);
    let failedOnce = 0;
    const result = await processSource(client, source, "Refunds within 30 days.", fakeEmbed());
    expect(result).toEqual({ ok: false, reason: "save_failed" });
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test("the wrong number of vectors fails, with nothing saved", async () => {
    const { client } = pgliteServiceClient(db);
    const short = vi.fn(async (texts: string[]) => texts.slice(1).map(() => new Array<number>(DIMENSIONS).fill(0)));
    expect(await processSource(client, source, textOfChunks(3), { embed: short })).toEqual({
      ok: false,
      reason: "embedding_failed",
    });
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test(`over ${MAX_CHUNKS_PER_SOURCE} chunks fails as too_long before any embedding`, async () => {
    const { client } = pgliteServiceClient(db);
    const { embed } = fakeEmbed();
    const text = Array.from({ length: MAX_CHUNKS_PER_SOURCE + 1 }, (_, i) => `Paragraph ${i}.${" filler".repeat(180)}`).join("\n\n");
    expect(chunkText(text).length).toBeGreaterThan(MAX_CHUNKS_PER_SOURCE);

    expect(await processSource(client, source, text, { embed })).toEqual({ ok: false, reason: "too_long" });
    expect(embed).not.toHaveBeenCalled();
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test("exactly the cap is allowed", async () => {
    const { client } = pgliteServiceClient(db);
    const text = Array.from({ length: MAX_CHUNKS_PER_SOURCE }, (_, i) => `P${i}.${" filler".repeat(180)}`).join("\n\n");
    expect(chunkText(text)).toHaveLength(MAX_CHUNKS_PER_SOURCE);
    expect(await processSource(client, source, text, fakeEmbed())).toEqual({ ok: true, chunkCount: MAX_CHUNKS_PER_SOURCE });
  }, 30_000);

  test("blank text fails as empty", async () => {
    const { client } = pgliteServiceClient(db);
    expect(await processSource(client, source, "  \n ", fakeEmbed())).toEqual({ ok: false, reason: "empty" });
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test("past the time budget it stops between rounds and cleans up", async () => {
    const { client } = pgliteServiceClient(db);
    let clock = 0;
    const { embed } = fakeEmbed();
    const slow = vi.fn(async (texts: string[]) => {
      clock += 1000;
      return embed(texts);
    });
    const result = await processSource(client, source, textOfChunks(EMBED_BATCH_SIZE * 3), {
      embed: slow,
      now: () => clock,
      budgetMs: 1500,
    });
    expect(result).toEqual({ ok: false, reason: "timed_out" });
    expect(slow).toHaveBeenCalledTimes(2);
    expect(await state()).toEqual({ status: "failed", chunks: [] });
  });

  test("the failure log names the source and reason, never the text", async () => {
    const { client } = pgliteServiceClient(db);
    const secret = "The vault code is 4417.";
    const failing = vi.fn(async () => {
      throw new Error("boom");
    });
    await processSource(client, source, secret, { embed: failing });
    expect(errorLog).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(errorLog.mock.calls);
    expect(logged).toContain(SOURCE);
    expect(logged).toContain("embedding_failed");
    expect(logged).not.toContain("4417");
  });
});
