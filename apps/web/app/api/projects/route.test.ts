import { MAX_PROJECT_NAME_CHARS, PLAN_LIMITS, publicKeySchema } from "@repo/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  addAccount,
  addProject,
  createFakeDatabase,
  fakeClient,
  type FakeDatabase,
} from "../../../lib/projects/fake-supabase";

const state = vi.hoisted(() => ({
  userId: null as string | null,
  db: null as unknown as FakeDatabase,
}));

vi.mock("../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../lib/supabase/owner", () => ({
  createOwnerClient: () => fakeClient(state.db, { kind: "owner", userId: state.userId }),
}));
vi.mock("../../../lib/supabase/service", () => ({
  // An empty `knowledge` bucket: project delete removes the project's files first.
  createServiceClient: () => ({
    ...fakeClient(state.db, { kind: "service" }),
    storage: {
      from: () => ({
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
  }),
}));

const collection = await import("./route");
const item = await import("./[id]/route");

const FREE = "user_free";
const PRO = "user_pro";
const OTHER = "user_other";
const MISSING_ID = "00000000-0000-4000-8000-0000000000ff";

const url = "https://app.example/api/projects";
const post = (body: unknown) =>
  collection.POST(
    new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const patch = (id: string, body: unknown) =>
  item.PATCH(
    new Request(`${url}/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    { params: Promise.resolve({ id }) },
  );
const del = (id: string) =>
  item.DELETE(new Request(`${url}/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });

async function errorOf(res: Response) {
  return ((await res.json()) as { error: { code: string; message: string } }).error;
}

beforeEach(() => {
  state.db = createFakeDatabase();
  state.userId = FREE;
  addAccount(state.db, FREE, "free");
  addAccount(state.db, PRO, "pro");
  addAccount(state.db, OTHER, "pro");
});
afterEach(() => vi.restoreAllMocks());

describe("signed out", () => {
  test("every route answers 401 and touches nothing", async () => {
    state.userId = null;
    const theirs = addProject(state.db, OTHER, "Theirs");
    for (const res of [
      await collection.GET(),
      await post({ name: "New" }),
      await patch(theirs.id, { name: "Renamed" }),
      await del(theirs.id),
    ]) {
      expect(res.status).toBe(401);
      expect(await errorOf(res)).toEqual({ code: "unauthorized", message: expect.any(String) });
    }
    expect(state.db.projects).toEqual([theirs]);
  });
});

describe("GET /api/projects", () => {
  test("lists only the caller's projects, oldest first", async () => {
    const first = addProject(state.db, PRO, "First");
    addProject(state.db, OTHER, "Not mine");
    const second = addProject(state.db, PRO, "Second");
    state.userId = PRO;

    const res = await collection.GET();
    expect(res.status).toBe(200);
    const { projects } = (await res.json()) as { projects: { id: string; ownerId: string }[] };
    expect(projects.map((p) => p.id)).toEqual([first.id, second.id]);
    expect(projects.every((p) => p.ownerId === PRO)).toBe(true);
  });

  test("returns each project in the shared Project shape", async () => {
    const row = addProject(state.db, FREE, "Mine");
    const res = await collection.GET();
    expect(await res.json()).toEqual({
      projects: [
        {
          id: row.id,
          ownerId: FREE,
          name: "Mine",
          publicKey: row.public_key,
          messagesUsed: 0,
          periodStart: row.period_start,
          createdAt: row.created_at,
        },
      ],
    });
  });

  test("a database error gets 500 without its text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.db.failNext = "relation secret_table does not exist";
    const res = await collection.GET();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
  });
});

describe("POST /api/projects", () => {
  test("creates a project with its public key, for the caller", async () => {
    const res = await post({ name: "  My site  " });
    expect(res.status).toBe(201);
    const { project } = (await res.json()) as {
      project: { ownerId: string; name: string; publicKey: string };
    };
    expect(project.ownerId).toBe(FREE);
    expect(project.name).toBe("My site");
    expect(publicKeySchema.safeParse(project.publicKey).success).toBe(true);
    expect(state.db.projects).toHaveLength(1);
  });

  test("refuses the 2nd project on Free with 402", async () => {
    expect((await post({ name: "One" })).status).toBe(201);
    const res = await post({ name: "Two" });
    expect(res.status).toBe(402);
    expect(await errorOf(res)).toEqual({ code: "plan_limit_reached", message: expect.any(String) });
    expect(state.db.projects).toHaveLength(PLAN_LIMITS.free.projects);
  });

  test("refuses the 6th project on Pro with 402", async () => {
    state.userId = PRO;
    for (let i = 1; i <= PLAN_LIMITS.pro.projects; i++) {
      expect((await post({ name: `Project ${i}` })).status).toBe(201);
    }
    const res = await post({ name: "One too many" });
    expect(res.status).toBe(402);
    expect((await errorOf(res)).code).toBe("plan_limit_reached");
  });

  test("the plan comes from the database, never from the request", async () => {
    // A Free owner claiming Pro in every way a request could.
    const claim = { name: "One", plan: "pro", projectLimit: 99, p_project_limit: 99 };
    await post(claim);
    const res = await collection.POST(
      new Request(`${url}?plan=pro`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Plan": "pro" },
        body: JSON.stringify({ ...claim, name: "Two" }),
      }),
    );
    expect(res.status).toBe(402);
    expect(state.db.projects).toHaveLength(1);
  });

  test.each([
    ["no body", undefined],
    ["a body that isn't JSON", "{not json"],
    ["no name", {}],
    ["a blank name", { name: "   " }],
    ["a name that is too long", { name: "x".repeat(MAX_PROJECT_NAME_CHARS + 1) }],
    ["a name that isn't text", { name: 42 }],
  ])("%s gets 400", async (_case, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("invalid_input");
    expect(state.db.projects).toEqual([]);
  });

  test("a first request creates the account on Free, then the project", async () => {
    state.userId = "user_just_signed_up";
    const res = await post({ name: "First" });
    expect(res.status).toBe(201);
    expect(state.db.accounts).toContainEqual(
      expect.objectContaining({ clerk_user_id: "user_just_signed_up", plan: "free" }),
    );
    // And it is on Free: the next one is refused.
    expect((await post({ name: "Second" })).status).toBe(402);
  });

  test("ensuring the account never changes an existing plan", async () => {
    state.userId = PRO;
    expect((await post({ name: "One" })).status).toBe(201);
    expect((await post({ name: "Two" })).status).toBe(201);
    expect(state.db.accounts.find((a) => a.clerk_user_id === PRO)?.plan).toBe("pro");
  });

  test("an unknown stored plan gets 500, never a bigger limit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.db.accounts.find((a) => a.clerk_user_id === FREE)!.plan = "enterprise";
    const res = await post({ name: "One" });
    expect(res.status).toBe(500);
    expect(state.db.projects).toEqual([]);
  });
});

describe("PATCH /api/projects/:id", () => {
  test("renames the caller's project", async () => {
    const mine = addProject(state.db, FREE, "Old");
    const res = await patch(mine.id, { name: "New name" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      project: expect.objectContaining({ id: mine.id, name: "New name" }),
    });
  });

  test("accepts a name of exactly MAX_PROJECT_NAME_CHARS and refuses one longer", async () => {
    const mine = addProject(state.db, FREE, "Old");
    const longest = "x".repeat(MAX_PROJECT_NAME_CHARS);
    expect((await patch(mine.id, { name: longest })).status).toBe(200);
    const res = await patch(mine.id, { name: `${longest}x` });
    expect(res.status).toBe(400);
    expect(state.db.projects[0]!.name).toBe(longest);
  });

  test("another owner's project gets 404 and stays as it was", async () => {
    const theirs = addProject(state.db, OTHER, "Theirs");
    const res = await patch(theirs.id, { name: "Hijacked" });
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe("not_found");
    expect(state.db.projects[0]!.name).toBe("Theirs");
  });

  test("an unknown id gets 404", async () => {
    expect((await patch(MISSING_ID, { name: "Name" })).status).toBe(404);
  });

  test.each([
    ["an id that isn't a UUID", "not-a-uuid", { name: "Name" }],
    ["a blank name", MISSING_ID, { name: "" }],
    ["no name", MISSING_ID, {}],
  ])("%s gets 400", async (_case, id, body) => {
    const res = await patch(id, body);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("invalid_input");
  });
});

describe("DELETE /api/projects/:id", () => {
  test("deletes the caller's project with 204 and no body", async () => {
    const mine = addProject(state.db, FREE, "Mine");
    const res = await del(mine.id);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(state.db.projects).toEqual([]);
  });

  test("another owner's project gets 404 and is kept", async () => {
    const theirs = addProject(state.db, OTHER, "Theirs");
    const res = await del(theirs.id);
    expect(res.status).toBe(404);
    expect(state.db.projects).toEqual([theirs]);
  });

  test("an unknown id gets 404, a malformed one 400", async () => {
    expect((await del(MISSING_ID)).status).toBe(404);
    expect((await del("nope")).status).toBe(400);
  });

  test("after deleting on Free, the owner can create a project again", async () => {
    const mine = addProject(state.db, FREE, "Mine");
    expect((await post({ name: "Second" })).status).toBe(402);
    await del(mine.id);
    expect((await post({ name: "Second" })).status).toBe(201);
  });
});
