import { readFile } from "node:fs/promises";
import { MAX_KNOWLEDGE_FILE_BYTES } from "@repo/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addAccount,
  addProject,
  addSource,
  createWorld,
  uploadClient,
  type SourceRow,
  type UploadWorld,
} from "../upload-url/test-fakes";

const state = vi.hoisted(() => ({
  userId: null as string | null,
  world: null as unknown as UploadWorld,
  afterCallbacks: [] as (() => Promise<void>)[],
}));

vi.mock("server-only", () => ({}));
vi.mock("../../../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../../../lib/supabase/owner", () => ({
  createOwnerClient: () => uploadClient(state.world, { kind: "owner", userId: state.userId }),
}));
vi.mock("../../../../../../lib/supabase/service", () => ({
  createServiceClient: () => uploadClient(state.world, { kind: "service" }),
}));
const processSource = vi.fn<(...args: unknown[]) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
vi.mock("../../../../../../lib/knowledge/process", () => ({
  processSource: (...args: unknown[]) => processSource(...args),
}));
vi.mock("next/server", () => ({ after: (callback: () => Promise<void>) => state.afterCallbacks.push(callback) }));

const route = await import("./route");

const FREE = "user_free";
const OTHER = "user_other";
const HOURS = 3600 * 1000;

// A real 2-page PDF (from the knowledge processing tests).
const REAL_PDF = new Uint8Array(await readFile(new URL("../../../../../../lib/knowledge/__fixtures__/sample.pdf", import.meta.url)));
const utf8 = (s: string) => new TextEncoder().encode(s);

const finalize = (projectId: string, body: unknown) =>
  route.POST(
    new Request(`https://app.example/api/projects/${projectId}/knowledge/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: projectId }) },
  );
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; message: string } }).error;
const runAfter = async () => {
  for (const callback of state.afterCallbacks.splice(0)) await callback();
};
const statusOf = (source: SourceRow) => state.world.sources.find((s) => s.id === source.id)?.status;

let mine: { id: string };
let theirs: { id: string };

/** An uploading source in `project` whose file holds `bytes` (or no file at all). */
function uploaded(project: { id: string }, bytes: Uint8Array | null, row: Partial<SourceRow> = {}): SourceRow {
  const source = addSource(state.world, { project_id: project.id, ...row });
  if (bytes) state.world.objects.set(source.storage_key!, bytes);
  return source;
}

beforeEach(() => {
  state.world = createWorld();
  state.afterCallbacks = [];
  state.userId = FREE;
  processSource.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  addAccount(state.world.db, FREE, "free");
  addAccount(state.world.db, OTHER, "pro");
  mine = addProject(state.world.db, FREE, "Mine");
  theirs = addProject(state.world.db, OTHER, "Theirs");
});
afterEach(() => vi.restoreAllMocks());

describe("POST /api/projects/:id/knowledge/finalize", () => {
  test("a real PDF: 200 with the source processing, then extracted and processed after the response", async () => {
    const source = uploaded(mine, REAL_PDF);
    const res = await finalize(mine.id, { sourceId: source.id });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { source: Record<string, unknown> };
    expect(body.source).toMatchObject({ id: source.id, projectId: mine.id, type: "pdf", status: "processing" });
    expect(processSource).not.toHaveBeenCalled();

    await runAfter();
    expect(processSource).toHaveBeenCalledTimes(1);
    expect(processSource.mock.calls[0]!.slice(1)).toEqual([
      { id: source.id, projectId: mine.id },
      "Askwell returns policy.\nRefunds are accepted within 30 days.\n\nSupport hours are 9am to 5pm.",
    ]);
    // The file is kept: it belongs to the source until the source is deleted.
    expect(state.world.removed).toEqual([]);
  });

  test("a Markdown file is decoded and processed", async () => {
    const source = uploaded(mine, utf8("# FAQ\n\nWe ship worldwide."), { type: "md", title: "faq.md" });
    expect((await finalize(mine.id, { sourceId: source.id })).status).toBe(200);
    await runAfter();
    expect(processSource.mock.calls[0]![2]).toBe("# FAQ\n\nWe ship worldwide.");
  });

  test("finalizing twice: the second gets 404 and nothing is processed again", async () => {
    const source = uploaded(mine, REAL_PDF);
    expect((await finalize(mine.id, { sourceId: source.id })).status).toBe(200);
    const again = await finalize(mine.id, { sourceId: source.id });
    expect(again.status).toBe(404);
    expect((await errorOf(again)).code).toBe("not_found");
    await runAfter();
    expect(processSource).toHaveBeenCalledTimes(1);
  });

  test("a fake PDF (wrong bytes): 400, the object is deleted and the source failed", async () => {
    const source = uploaded(mine, utf8("<html>not really a pdf</html>"));
    const res = await finalize(mine.id, { sourceId: source.id });
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toEqual({ code: "invalid_input", message: "The file isn't a valid PDF." });
    expect(state.world.removed).toEqual([source.storage_key]);
    expect(state.world.objects.has(source.storage_key!)).toBe(false);
    expect(statusOf(source)).toBe("failed");
    expect(state.afterCallbacks).toEqual([]);
  });

  test("a real size over 10 MB is refused: 400, deleted, failed (whatever size was declared)", async () => {
    const big = new Uint8Array(MAX_KNOWLEDGE_FILE_BYTES + 1);
    big.set(utf8("%PDF-1.7"));
    const source = uploaded(mine, big);
    const res = await finalize(mine.id, { sourceId: source.id });
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toBe("The file is larger than 10 MB.");
    expect(state.world.removed).toEqual([source.storage_key]);
    expect(statusOf(source)).toBe("failed");
  });

  test("exactly 10 MB is accepted", async () => {
    const max = new Uint8Array(MAX_KNOWLEDGE_FILE_BYTES);
    max.set(utf8("%PDF-1.7"));
    expect((await finalize(mine.id, { sourceId: uploaded(mine, max).id })).status).toBe(200);
  });

  test("an empty file: 400, deleted, failed", async () => {
    const source = uploaded(mine, new Uint8Array(), { type: "txt" });
    const res = await finalize(mine.id, { sourceId: source.id });
    expect(res.status).toBe(400);
    expect(statusOf(source)).toBe("failed");
    expect(state.world.removed).toEqual([source.storage_key]);
  });

  test("never uploaded: 400 and the source failed", async () => {
    const source = uploaded(mine, null);
    const res = await finalize(mine.id, { sourceId: source.id });
    expect(res.status).toBe(400);
    expect((await errorOf(res)).message).toBe("The file wasn't uploaded. Upload it again.");
    expect(statusOf(source)).toBe("failed");
  });

  test("a PDF whose text can't be read: failed and deleted after the response", async () => {
    const source = uploaded(mine, utf8("%PDF-1.4 but nothing else"));
    expect((await finalize(mine.id, { sourceId: source.id })).status).toBe(200);
    await runAfter();
    expect(processSource).not.toHaveBeenCalled();
    expect(statusOf(source)).toBe("failed");
    expect(state.world.removed).toEqual([source.storage_key]);
  });

  test("a reservation 2 hours or older: 404 'expired', nothing changed", async () => {
    const source = uploaded(mine, REAL_PDF, { created_at: new Date(Date.now() - 2 * HOURS - 1000).toISOString() });
    const res = await finalize(mine.id, { sourceId: source.id });
    expect(res.status).toBe(404);
    expect(await errorOf(res)).toEqual({ code: "not_found", message: "This upload expired. Upload the file again." });
    expect(statusOf(source)).toBe("uploading");
    expect(state.world.removed).toEqual([]);
  });

  test("another owner's project: 404, their source untouched", async () => {
    const source = uploaded(theirs, REAL_PDF);
    const res = await finalize(theirs.id, { sourceId: source.id });
    expect(res.status).toBe(404);
    expect(state.world.rpcCalls).toEqual([]);
    expect(statusOf(source)).toBe("uploading");
  });

  test("another project's source id under my project: 404, untouched", async () => {
    const source = uploaded(theirs, REAL_PDF);
    const res = await finalize(mine.id, { sourceId: source.id });
    expect(res.status).toBe(404);
    expect(statusOf(source)).toBe("uploading");
    expect(state.world.removed).toEqual([]);
  });

  test("pasted text can't be finalized", async () => {
    const text = addSource(state.world, { project_id: mine.id, type: "text", storage_key: null, status: "processing" });
    expect((await finalize(mine.id, { sourceId: text.id })).status).toBe(404);
  });

  test("signed out: 401", async () => {
    state.userId = null;
    const res = await finalize(mine.id, { sourceId: uploaded(mine, REAL_PDF).id });
    expect(res.status).toBe(401);
  });

  test.each([
    ["missing sourceId", {}],
    ["malformed sourceId", { sourceId: "nope" }],
    ["not JSON", "nope"],
  ])("%s: 400, nothing claimed", async (_name, body) => {
    const res = await finalize(mine.id, body);
    expect(res.status).toBe(400);
    expect(state.world.rpcCalls).toEqual([]);
  });

  test("exports maxDuration 300 for the after() processing", () => {
    expect(route.maxDuration).toBe(300);
  });
});
