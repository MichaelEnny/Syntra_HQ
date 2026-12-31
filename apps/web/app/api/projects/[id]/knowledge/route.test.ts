import { MAX_KNOWLEDGE_TEXT_CHARS, MAX_KNOWLEDGE_TITLE_CHARS, PLAN_LIMITS } from "@repo/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addAccount,
  addProject,
  createFakeDatabase,
  fakeClient,
  type FakeDatabase,
} from "../../../../../lib/projects/fake-supabase";

/**
 * The shared fake covers accounts and projects (with the owner-only rule). This test
 * adds what the route needs on top: a knowledge_sources table that owners can read
 * only for their own projects, and reserve_knowledge_source with its limit check.
 * The real function is tested on pglite in packages/db.
 */
interface SourceRow {
  id: string;
  project_id: string;
  title: string;
  type: string;
  storage_key: string | null;
  status: string;
  created_at: string;
}

const state = vi.hoisted(() => ({
  userId: null as string | null,
  db: null as unknown as FakeDatabase,
  sources: [] as SourceRow[],
  rpcCalls: [] as Record<string, unknown>[],
  afterCallbacks: [] as (() => Promise<void>)[],
}));

type Viewer = { kind: "owner"; userId: string | null } | { kind: "service" };

function clientFor(viewer: Viewer) {
  const base = fakeClient(state.db, viewer);
  const ownsProject = (projectId: string) =>
    viewer.kind === "service" || state.db.projects.some((p) => p.id === projectId && p.owner_id === viewer.userId);
  return {
    from(table: string) {
      if (table !== "knowledge_sources") return base.from(table as "accounts" | "projects");
      const filters: [string, unknown][] = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => (filters.push([column, value]), query),
        maybeSingle: async () => {
          const row = state.sources.find(
            (s) =>
              ownsProject(s.project_id) &&
              filters.every(([column, value]) => (s as unknown as Record<string, unknown>)[column] === value),
          );
          return { data: row ? { ...row } : null, error: null };
        },
      };
      return query;
    },
    async rpc(fn: string, args: Record<string, unknown>) {
      if (fn !== "reserve_knowledge_source") return base.rpc(fn, args);
      if (viewer.kind !== "service") return { data: null, error: { message: `permission denied for function ${fn}` } };
      state.rpcCalls.push(args);
      const projectId = args.p_project_id as string;
      if (!state.db.projects.some((p) => p.id === projectId)) return { data: [{ status: "not_found", source_id: null }], error: null };
      if (state.sources.filter((s) => s.project_id === projectId).length >= (args.p_source_limit as number)) {
        return { data: [{ status: "limit_reached", source_id: null }], error: null };
      }
      const row: SourceRow = {
        id: `00000000-0000-4000-9000-${String(state.sources.length + 1).padStart(12, "0")}`,
        project_id: projectId,
        title: args.p_title as string,
        type: args.p_type as string,
        storage_key: (args.p_storage_key as string | null) ?? null,
        status: args.p_type === "text" ? "processing" : "uploading",
        created_at: "2026-12-31T12:00:00.000Z",
      };
      state.sources.push(row);
      return { data: [{ status: "ok", source_id: row.id }], error: null };
    },
  };
}

vi.mock("../../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../../lib/supabase/owner", () => ({
  createOwnerClient: () => clientFor({ kind: "owner", userId: state.userId }),
}));
vi.mock("../../../../../lib/supabase/service", () => ({ createServiceClient: () => clientFor({ kind: "service" }) }));
const processSource = vi.fn<(...args: unknown[]) => Promise<{ ok: boolean; chunkCount: number }>>(
  async () => ({ ok: true, chunkCount: 1 }),
);
vi.mock("../../../../../lib/knowledge/process", () => ({ processSource: (...args: unknown[]) => processSource(...args) }));
vi.mock("next/server", () => ({ after: (callback: () => Promise<void>) => state.afterCallbacks.push(callback) }));

const route = await import("./route");

const FREE = "user_free";
const PRO = "user_pro";
const OTHER = "user_other";

const post = (projectId: string, body: unknown) =>
  route.POST(
    new Request(`https://app.example/api/projects/${projectId}/knowledge`, {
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
const valid = { title: "Returns policy", text: "Refunds are accepted within 30 days." };

let mine: { id: string };
let theirs: { id: string };

beforeEach(() => {
  state.db = createFakeDatabase();
  state.sources = [];
  state.rpcCalls = [];
  state.afterCallbacks = [];
  state.userId = FREE;
  processSource.mockClear();
  addAccount(state.db, FREE, "free");
  addAccount(state.db, PRO, "pro");
  addAccount(state.db, OTHER, "pro");
  mine = addProject(state.db, FREE, "Mine");
  theirs = addProject(state.db, OTHER, "Theirs");
});
afterEach(() => vi.restoreAllMocks());

describe("POST /api/projects/:id/knowledge", () => {
  test("201 with the source as processing, then processes it after the response", async () => {
    const res = await post(mine.id, valid);
    expect(res.status).toBe(201);
    const { source } = (await res.json()) as { source: Record<string, unknown> };
    expect(source).toEqual({
      id: expect.any(String),
      projectId: mine.id,
      title: "Returns policy",
      type: "text",
      status: "processing",
      createdAt: "2026-12-31T12:00:00.000Z",
    });

    // Nothing is processed before the response is sent.
    expect(processSource).not.toHaveBeenCalled();
    await runAfter();
    expect(processSource).toHaveBeenCalledTimes(1);
    expect(processSource.mock.calls[0]!.slice(1)).toEqual([
      { id: source.id, projectId: mine.id },
      "Refunds are accepted within 30 days.",
    ]);
  });

  test("reserves a text source with no storage key and the plan's limit, via the service client", async () => {
    await post(mine.id, valid);
    expect(state.rpcCalls).toEqual([
      {
        p_project_id: mine.id,
        p_title: "Returns policy",
        p_type: "text",
        p_storage_key: null,
        p_source_limit: PLAN_LIMITS.free.knowledgeSources,
      },
    ]);
  });

  test("trims the title and text, and strips NUL characters", async () => {
    await post(mine.id, { title: "  Title  ", text: "  a\u0000b  " });
    await runAfter();
    expect(state.sources[0]!.title).toBe("Title");
    expect(processSource.mock.calls[0]![2]).toBe("ab");
  });

  test("signed out: 401, nothing reserved", async () => {
    state.userId = null;
    const res = await post(mine.id, valid);
    expect(res.status).toBe(401);
    expect(await errorOf(res)).toEqual({ code: "unauthorized", message: expect.any(String) });
    expect(state.rpcCalls).toEqual([]);
  });

  test("another owner's project: 404, nothing reserved", async () => {
    const res = await post(theirs.id, valid);
    expect(res.status).toBe(404);
    expect(await errorOf(res)).toEqual({ code: "not_found", message: expect.any(String) });
    expect(state.rpcCalls).toEqual([]);
    expect(state.afterCallbacks).toEqual([]);
  });

  test("a missing project: 404", async () => {
    expect((await post("00000000-0000-4000-8000-0000000000ff", valid)).status).toBe(404);
  });

  test("a malformed project id: 400", async () => {
    const res = await post("not-a-uuid", valid);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("invalid_input");
  });

  test.each([
    ["no body", "not json"],
    ["missing title", { text: "x" }],
    ["missing text", { title: "x" }],
    ["blank title", { title: "   ", text: "x" }],
    ["blank text", { title: "x", text: "  " }],
    ["title too long", { title: "t".repeat(MAX_KNOWLEDGE_TITLE_CHARS + 1), text: "x" }],
    ["text too long", { title: "x", text: "t".repeat(MAX_KNOWLEDGE_TEXT_CHARS + 1) }],
  ])("%s: 400, nothing reserved", async (_name, body) => {
    const res = await post(mine.id, body);
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toEqual({ code: "invalid_input", message: expect.any(String) });
    expect(state.rpcCalls).toEqual([]);
  });

  test("Free: the 4th source gets 402 plan_limit_reached, and nothing is processed", async () => {
    for (let i = 0; i < PLAN_LIMITS.free.knowledgeSources; i++) {
      expect((await post(mine.id, valid)).status).toBe(201);
    }
    state.afterCallbacks = [];
    const res = await post(mine.id, valid);
    expect(res.status).toBe(402);
    expect(await errorOf(res)).toEqual({
      code: "plan_limit_reached",
      message: "Your plan allows 3 knowledge sources per project. Upgrade or delete one to add another.",
    });
    expect(state.sources).toHaveLength(3);
    expect(state.afterCallbacks).toEqual([]);
  });

  test("Pro: the 26th source gets 402", async () => {
    state.userId = PRO;
    const pro = addProject(state.db, PRO, "Pro project");
    for (let i = 0; i < PLAN_LIMITS.pro.knowledgeSources; i++) {
      expect((await post(pro.id, valid)).status).toBe(201);
    }
    const res = await post(pro.id, valid);
    expect(res.status).toBe(402);
    expect((await errorOf(res)).code).toBe("plan_limit_reached");
    expect(state.rpcCalls.at(-1)!.p_source_limit).toBe(25);
  });

  test("the plan comes from the database, never the request", async () => {
    for (let i = 0; i < 3; i++) await post(mine.id, valid);
    const res = await route.POST(
      new Request(`https://app.example/api/projects/${mine.id}/knowledge?plan=pro`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Plan": "pro" },
        body: JSON.stringify({ ...valid, plan: "pro", sourceLimit: 25 }),
      }),
      { params: Promise.resolve({ id: mine.id }) },
    );
    expect(res.status).toBe(402);
  });

  test("a database error: 500 with the generic message, details only in the server log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.db.failNext = "connection reset";
    const res = await post(mine.id, valid);
    expect(res.status).toBe(500);
    expect(await errorOf(res)).toEqual({ code: "internal_error", message: "Something went wrong. Try again." });
    expect(JSON.stringify(log.mock.calls)).toContain("connection reset");
  });

  test("exports maxDuration 300 for the after() processing", () => {
    expect(route.maxDuration).toBe(300);
  });
});
