import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addAccount,
  addProject,
  createFakeDatabase,
  fakeClient,
  type FakeDatabase,
} from "../../../../lib/projects/fake-supabase";

/**
 * DELETE /api/projects/:id with file cleanup. The shared fake covers projects (with
 * the owner-only rule); this test adds the `knowledge` bucket, listed one folder
 * level at a time like Storage.
 */
const state = vi.hoisted(() => ({
  userId: null as string | null,
  db: null as unknown as FakeDatabase,
  objects: new Set<string>(),
  log: [] as string[],
  fail: null as "list" | "remove" | null,
}));

type Viewer = { kind: "owner"; userId: string | null } | { kind: "service" };

function clientFor(viewer: Viewer) {
  const base = fakeClient(state.db, viewer);
  return {
    from: (table: "accounts" | "projects") => {
      const query = base.from(table);
      const remove = query.delete.bind(query);
      query.delete = () => (state.log.push(`delete project`), remove());
      return query;
    },
    rpc: base.rpc,
    storage: {
      from(bucket: string) {
        if (viewer.kind !== "service") throw new Error("only the service client touches Storage");
        expect(bucket).toBe("knowledge");
        return {
          async list(folder: string, options: { limit: number; offset: number }) {
            if (state.fail === "list") return { data: null, error: { message: "list broke" } };
            const entries = new Map<string, { name: string; id: string | null }>();
            for (const key of state.objects) {
              if (!key.startsWith(`${folder}/`)) continue;
              const [name, ...rest] = key.slice(folder.length + 1).split("/");
              entries.set(name!, { name: name!, id: rest.length ? null : "file" });
            }
            const sorted = [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
            return { data: sorted.slice(options.offset, options.offset + options.limit), error: null };
          },
          async remove(keys: string[]) {
            if (state.fail === "remove") return { data: null, error: { message: "remove broke" } };
            state.log.push(`remove ${keys.length}`);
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

const del = (id: string) =>
  route.DELETE(new Request(`https://app.example/api/projects/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });

let mine: { id: string };
let theirs: { id: string };

beforeEach(() => {
  state.db = createFakeDatabase();
  state.objects = new Set();
  state.log = [];
  state.fail = null;
  state.userId = OWNER;
  addAccount(state.db, OWNER, "pro");
  addAccount(state.db, OTHER, "pro");
  mine = addProject(state.db, OWNER, "Mine");
  theirs = addProject(state.db, OTHER, "Theirs");
});
afterEach(() => vi.restoreAllMocks());

describe("DELETE /api/projects/:id", () => {
  test("removes every object under the project's prefix first, then the project; 204", async () => {
    state.objects = new Set([`${mine.id}/a/one.pdf`, `${mine.id}/b/two.md`, `${mine.id}/c/three.txt`, `${theirs.id}/d/keep.pdf`]);
    const res = await del(mine.id);
    expect(res.status).toBe(204);
    expect(state.log).toEqual(["remove 3", "delete project"]);
    expect([...state.objects]).toEqual([`${theirs.id}/d/keep.pdf`]);
    expect(state.db.projects.map((p) => p.id)).toEqual([theirs.id]);
  });

  test("a project with no files is deleted with no remove call", async () => {
    expect((await del(mine.id)).status).toBe(204);
    expect(state.log).toEqual(["delete project"]);
  });

  test.each(["list", "remove"] as const)("a storage %s failure: 500, the project and its files are kept, and it's logged", async (fail) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.objects = new Set([`${mine.id}/a/one.pdf`]);
    state.fail = fail;
    const res = await del(mine.id);
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("internal_error");
    expect(state.db.projects.map((p) => p.id)).toContain(mine.id);
    expect(state.objects.size).toBe(1);
    expect(JSON.stringify(log.mock.calls)).toContain(`${fail} broke`);
  });

  test("another owner's project: 404, nothing listed or removed", async () => {
    state.objects = new Set([`${theirs.id}/d/keep.pdf`]);
    const res = await del(theirs.id);
    expect(res.status).toBe(404);
    expect(state.log).toEqual([]);
    expect(state.objects.size).toBe(1);
    expect(state.db.projects).toHaveLength(2);
  });

  test("signed out: 401, nothing touched", async () => {
    state.userId = null;
    expect((await del(mine.id)).status).toBe(401);
    expect(state.log).toEqual([]);
  });
});
