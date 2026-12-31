import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addAccount,
  addProject,
  createFakeDatabase,
  fakeClient,
  type FakeDatabase,
} from "../../../../lib/projects/fake-supabase";

/**
 * The shared fake covers accounts and projects (with the owner-only rule). This test
 * adds knowledge_sources (owners see only their own projects'), their chunks (which
 * go with a deleted source, like ON DELETE CASCADE), and the `knowledge` bucket.
 */
interface SourceRow {
  id: string;
  project_id: string;
  storage_key: string | null;
}

const state = vi.hoisted(() => ({
  userId: null as string | null,
  db: null as unknown as FakeDatabase,
  sources: [] as SourceRow[],
  chunks: [] as { source_id: string }[],
  objects: new Set<string>(),
  log: [] as string[],
  failRemove: false,
}));

type Viewer = { kind: "owner"; userId: string | null } | { kind: "service" };

function clientFor(viewer: Viewer) {
  const base = fakeClient(state.db, viewer);
  const visible = (row: SourceRow) =>
    viewer.kind === "service" || state.db.projects.some((p) => p.id === row.project_id && p.owner_id === viewer.userId);
  return {
    from(table: string) {
      if (table !== "knowledge_sources") return base.from(table as "accounts" | "projects");
      const filters: [string, unknown][] = [];
      let deleting = false;
      const hits = () =>
        state.sources.filter(
          (row) => visible(row) && filters.every(([c, v]) => (row as unknown as Record<string, unknown>)[c] === v),
        );
      const query = {
        select: () => query,
        delete: () => ((deleting = true), query),
        eq: (column: string, value: unknown) => (filters.push([column, value]), query),
        maybeSingle: async () => ({ data: hits()[0] ? { ...hits()[0] } : null, error: null }),
        then: (resolve: (r: { data: null; error: null }) => unknown) => {
          if (deleting) {
            const gone = hits();
            state.log.push(`delete row ${gone.map((r) => r.id).join(",")}`);
            state.sources = state.sources.filter((r) => !gone.includes(r));
            state.chunks = state.chunks.filter((c) => !gone.some((r) => r.id === c.source_id));
          }
          return Promise.resolve({ data: null, error: null }).then(resolve);
        },
      };
      return query;
    },
    rpc: base.rpc,
    storage: {
      from(bucket: string) {
        if (viewer.kind !== "service") throw new Error("only the service client touches Storage");
        expect(bucket).toBe("knowledge");
        return {
          async remove(keys: string[]) {
            if (state.failRemove) return { data: null, error: { message: "storage unavailable" } };
            state.log.push(`remove ${keys.join(",")}`);
            keys.forEach((k) => state.objects.delete(k));
            return { data: [], error: null };
          },
        };
      },
    },
  };
}

vi.mock("../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../lib/supabase/owner", () => ({ createOwnerClient: () => clientFor({ kind: "owner", userId: state.userId }) }));
vi.mock("../../../../lib/supabase/service", () => ({ createServiceClient: () => clientFor({ kind: "service" }) }));

const route = await import("./route");

const OWNER = "user_owner";
const OTHER = "user_other";
let n = 0;

function addSource(projectId: string, withFile: boolean): SourceRow {
  const id = `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`;
  const row = { id, project_id: projectId, storage_key: withFile ? `${projectId}/k${n}/doc.pdf` : null };
  state.sources.push(row);
  state.chunks.push({ source_id: id }, { source_id: id });
  if (row.storage_key) state.objects.add(row.storage_key);
  return row;
}
const del = (id: string) =>
  route.DELETE(new Request(`https://app.example/api/knowledge/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string } }).error;

let mine: { id: string };
let theirs: { id: string };

beforeEach(() => {
  state.db = createFakeDatabase();
  state.sources = [];
  state.chunks = [];
  state.objects = new Set();
  state.log = [];
  state.failRemove = false;
  state.userId = OWNER;
  addAccount(state.db, OWNER, "free");
  addAccount(state.db, OTHER, "pro");
  mine = addProject(state.db, OWNER, "Mine");
  theirs = addProject(state.db, OTHER, "Theirs");
});
afterEach(() => vi.restoreAllMocks());

describe("DELETE /api/knowledge/:id", () => {
  test("a source with a file: the object is removed first, then the row (and its chunks); 204", async () => {
    const source = addSource(mine.id, true);
    const res = await del(source.id);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(state.log).toEqual([`remove ${source.storage_key}`, `delete row ${source.id}`]);
    expect(state.objects.size).toBe(0);
    expect(state.sources).toEqual([]);
    expect(state.chunks).toEqual([]);
  });

  test("a text source: only the row is deleted, Storage isn't touched", async () => {
    const source = addSource(mine.id, false);
    expect((await del(source.id)).status).toBe(204);
    expect(state.log).toEqual([`delete row ${source.id}`]);
  });

  test("other sources and their files are untouched", async () => {
    const keep = addSource(mine.id, true);
    await del(addSource(mine.id, true).id);
    expect(state.sources).toEqual([keep]);
    expect([...state.objects]).toEqual([keep.storage_key]);
  });

  test("another owner's source: 404, nothing removed", async () => {
    const source = addSource(theirs.id, true);
    const res = await del(source.id);
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe("not_found");
    expect(state.log).toEqual([]);
    expect(state.sources).toEqual([source]);
    expect(state.objects.has(source.storage_key!)).toBe(true);
  });

  test("a missing source: 404", async () => {
    expect((await del("00000000-0000-4000-9000-0000000000ff")).status).toBe(404);
  });

  test("a storage failure: 500 and the source is kept", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const source = addSource(mine.id, true);
    state.failRemove = true;
    const res = await del(source.id);
    expect(res.status).toBe(500);
    expect((await errorOf(res)).code).toBe("internal_error");
    expect(state.sources).toEqual([source]);
  });

  test("signed out: 401, nothing removed", async () => {
    state.userId = null;
    const res = await del(addSource(mine.id, true).id);
    expect(res.status).toBe(401);
    expect(state.log).toEqual([]);
  });

  test("a malformed id: 400", async () => {
    expect((await del("nope")).status).toBe(400);
  });
});
