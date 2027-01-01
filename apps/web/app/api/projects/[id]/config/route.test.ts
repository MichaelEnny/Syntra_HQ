import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  addAccount,
  addProject,
  createFakeDatabase,
  fakeClient,
  type FakeDatabase,
} from "../../../../../lib/projects/fake-supabase";

/**
 * PATCH /api/projects/:id/config. The shared fake covers accounts and projects (with
 * the owner-only rule); this test adds `widget_configs`, which owners may only read
 * and only the service client may write, like the real grants.
 */
interface ConfigRow {
  project_id: string;
  button_color: string;
  position: string;
  label: string;
  animation: string;
  header_text: string;
  show_badge: boolean;
}

const state = vi.hoisted(() => ({
  userId: null as string | null,
  db: null as unknown as FakeDatabase,
  configs: [] as ConfigRow[],
  writes: 0,
}));

type Viewer = { kind: "owner"; userId: string | null } | { kind: "service" };

function configsTable(viewer: Viewer) {
  return {
    update(values: Partial<ConfigRow>) {
      return {
        eq(column: "project_id", value: string) {
          return {
            select() {
              return {
                async maybeSingle() {
                  if (viewer.kind !== "service") {
                    return { data: null, error: { message: "permission denied for table widget_configs" } };
                  }
                  const row = state.configs.find((r) => r[column] === value);
                  if (!row) return { data: null, error: null };
                  state.writes++;
                  Object.assign(row, values);
                  return { data: { ...row }, error: null };
                },
              };
            },
          };
        },
      };
    },
  };
}

function clientFor(viewer: Viewer) {
  const base = fakeClient(state.db, viewer);
  return {
    from: (table: "accounts" | "projects" | "widget_configs") =>
      table === "widget_configs" ? configsTable(viewer) : base.from(table),
    rpc: base.rpc,
  };
}

vi.mock("../../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../../lib/supabase/owner", () => ({
  createOwnerClient: () => clientFor({ kind: "owner", userId: state.userId }),
}));
vi.mock("../../../../../lib/supabase/service", () => ({
  createServiceClient: () => clientFor({ kind: "service" }),
}));

const route = await import("./route");

const PRO = "user_pro";
const FREE = "user_free";
const OTHER = "user_other";

const defaults = (projectId: string): ConfigRow => ({
  project_id: projectId,
  button_color: "#000000",
  position: "bottom-right",
  label: "Chat with us",
  animation: "fade",
  header_text: "Chat with us",
  show_badge: true,
});

const patch = (id: string, body: unknown) =>
  route.PATCH(
    new Request(`https://app.example/api/projects/${id}/config`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

let proProject: { id: string };
let freeProject: { id: string };
let otherProject: { id: string };
let snapshot: () => string;

beforeEach(() => {
  state.db = createFakeDatabase();
  state.writes = 0;
  addAccount(state.db, PRO, "pro");
  addAccount(state.db, FREE, "free");
  addAccount(state.db, OTHER, "pro");
  proProject = addProject(state.db, PRO, "Pro site");
  freeProject = addProject(state.db, FREE, "Free site");
  otherProject = addProject(state.db, OTHER, "Someone else's site");
  state.configs = [defaults(proProject.id), defaults(freeProject.id), defaults(otherProject.id)];
  snapshot = () => JSON.stringify(state.configs);
  state.userId = PRO;
});

describe("PATCH /api/projects/:id/config", () => {
  test("401 when signed out, with nothing written", async () => {
    state.userId = null;
    const res = await patch(proProject.id, { buttonColor: "#ff0000" });
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
    expect(state.writes).toBe(0);
  });

  test("400 for a project id that isn't a UUID", async () => {
    const res = await patch("not-a-uuid", { buttonColor: "#ff0000" });
    expect(res.status).toBe(400);
  });

  test("404 for another owner's project, with nothing written", async () => {
    const before = snapshot();
    const res = await patch(otherProject.id, { buttonColor: "#ff0000" });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
    expect(snapshot()).toBe(before);
    expect(state.writes).toBe(0);
  });

  test("404 for a project that doesn't exist", async () => {
    const res = await patch("00000000-0000-4000-8000-999999999999", { buttonColor: "#ff0000" });
    expect(res.status).toBe(404);
  });

  test.each([
    ["not JSON", "{oops"],
    ["an empty object", {}],
    ["a bad color", { buttonColor: "red" }],
    ["an unknown position", { position: "middle" }],
    ["an empty label", { label: "" }],
    ["a wrong type", { showBadge: "yes" }],
    ["an unknown field", { buttonColor: "#ff0000", fontSize: 20 }],
  ])("400 for %s, with nothing written", async (_name, body) => {
    const before = snapshot();
    const res = await patch(proProject.id, body);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("invalid_input");
    expect(snapshot()).toBe(before);
  });

  test("402 for a Free owner, with nothing written", async () => {
    state.userId = FREE;
    const before = snapshot();
    const res = await patch(freeProject.id, { buttonColor: "#ff0000" });
    expect(res.status).toBe(402);
    expect((await res.json()).error.code).toBe("plan_required");
    expect(snapshot()).toBe(before);
    expect(state.writes).toBe(0);
  });

  test("a plan in the body never unlocks Pro: it's refused and nothing is written", async () => {
    state.userId = FREE;
    const before = snapshot();
    const res = await patch(freeProject.id, { buttonColor: "#ff0000", plan: "pro" });
    expect(res.status).not.toBe(200);
    expect(snapshot()).toBe(before);
    expect(state.db.accounts.find((a) => a.clerk_user_id === FREE)?.plan).toBe("free");
  });

  test("the plan comes from the database: a Pro owner is not downgraded by a body plan", async () => {
    const res = await patch(proProject.id, { buttonColor: "#ff0000", plan: "free" });
    // Unknown fields are rejected by the strict schema; the stored plan is untouched.
    expect(res.status).toBe(400);
    expect(state.db.accounts.find((a) => a.clerk_user_id === PRO)?.plan).toBe("pro");
  });

  test("200 for Pro: only the sent fields change, and the stored config comes back", async () => {
    const res = await patch(proProject.id, { buttonColor: "#ff0000", showBadge: false });
    expect(res.status).toBe(200);
    const expected = {
      buttonColor: "#ff0000",
      position: "bottom-right",
      label: "Chat with us",
      animation: "fade",
      headerText: "Chat with us",
      showBadge: false,
    };
    expect(await res.json()).toEqual({ config: expected });
    expect(state.configs.find((r) => r.project_id === proProject.id)).toEqual({
      ...defaults(proProject.id),
      button_color: "#ff0000",
      show_badge: false,
    });
    // Other projects' configs are untouched.
    expect(state.configs.find((r) => r.project_id === freeProject.id)).toEqual(defaults(freeProject.id));
    expect(state.configs.find((r) => r.project_id === otherProject.id)).toEqual(defaults(otherProject.id));
  });

  test("200 for Pro with every field", async () => {
    const all = {
      buttonColor: "#123abc",
      position: "top-left",
      label: "Help",
      animation: "scale",
      headerText: "Ask us anything",
      showBadge: false,
    };
    const res = await patch(proProject.id, all);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ config: all });
  });

  test("500 with a generic message when the project has no config row", async () => {
    state.configs = state.configs.filter((r) => r.project_id !== proProject.id);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await patch(proProject.id, { label: "Help" });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toEqual({ code: "internal_error", message: "Something went wrong. Try again." });
    spy.mockRestore();
  });
});
