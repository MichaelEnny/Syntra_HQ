import { describe, expect, test } from "vitest";
import { addAccount, addProject, createFakeDatabase, fakeClient } from "./fake-supabase";
import { readJson } from "./http";
import {
  DatabaseError,
  createProject,
  getOwnPlan,
  getOwnedProject,
  toProject,
} from "./projects";

// The fake mimics supabase-js closely enough for these functions; the cast says so.
type Client = Parameters<typeof getOwnPlan>[0];
const owner = (db: ReturnType<typeof createFakeDatabase>, userId: string) =>
  fakeClient(db, { kind: "owner", userId }) as unknown as Client;
const service = (db: ReturnType<typeof createFakeDatabase>) =>
  fakeClient(db, { kind: "service" }) as unknown as Client;

describe("toProject", () => {
  test("maps a row to the shared Project shape", () => {
    expect(
      toProject({
        id: "id",
        owner_id: "user",
        name: "Name",
        public_key: "pk_x",
        messages_used: 3,
        period_start: "2026-12-01T00:00:00Z",
        created_at: "2026-12-02T00:00:00Z",
      }),
    ).toEqual({
      id: "id",
      ownerId: "user",
      name: "Name",
      publicKey: "pk_x",
      messagesUsed: 3,
      periodStart: "2026-12-01T00:00:00Z",
      createdAt: "2026-12-02T00:00:00Z",
    });
  });
});

describe("getOwnPlan", () => {
  test("reads the caller's plan; an unknown value is Free; no row is null", async () => {
    const db = createFakeDatabase();
    addAccount(db, "user_pro", "pro");
    addAccount(db, "user_odd", "enterprise");
    expect(await getOwnPlan(owner(db, "user_pro"), "user_pro")).toBe("pro");
    expect(await getOwnPlan(owner(db, "user_odd"), "user_odd")).toBe("free");
    expect(await getOwnPlan(owner(db, "user_new"), "user_new")).toBeNull();
  });

  test("a database error throws DatabaseError", async () => {
    const db = createFakeDatabase();
    db.failNext = "boom";
    await expect(getOwnPlan(owner(db, "u"), "u")).rejects.toBeInstanceOf(DatabaseError);
  });
});

describe("getOwnedProject", () => {
  test("returns the caller's project and null for anyone else's", async () => {
    const db = createFakeDatabase();
    const mine = addProject(db, "user_a", "Mine");
    expect((await getOwnedProject(owner(db, "user_a"), mine.id))?.id).toBe(mine.id);
    expect(await getOwnedProject(owner(db, "user_b"), mine.id)).toBeNull();
  });
});

describe("createProject", () => {
  test("maps each create_project status", async () => {
    const db = createFakeDatabase();
    addAccount(db, "user_a", "free");
    expect((await createProject(service(db), "user_a", "One", 1)).status).toBe("ok");
    expect(await createProject(service(db), "user_a", "Two", 1)).toEqual({ status: "limit_reached" });
    expect(await createProject(service(db), "user_missing", "One", 1)).toEqual({
      status: "not_found",
    });
  });

  test("refuses to run on the owner client", async () => {
    const db = createFakeDatabase();
    addAccount(db, "user_a", "free");
    await expect(createProject(owner(db, "user_a"), "user_a", "One", 1)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("readJson", () => {
  test("parses JSON and gives undefined for anything else", async () => {
    const req = (body?: string) => new Request("https://x.example", { method: "POST", body });
    expect(await readJson(req('{"a":1}'))).toEqual({ a: 1 });
    expect(await readJson(req("{nope"))).toBeUndefined();
    expect(await readJson(req())).toBeUndefined();
  });
});
