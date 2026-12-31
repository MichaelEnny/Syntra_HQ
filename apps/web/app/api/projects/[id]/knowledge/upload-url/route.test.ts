import { MAX_KNOWLEDGE_FILE_BYTES, PLAN_LIMITS } from "@repo/shared";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { addAccount, addProject, createWorld, uploadClient, type UploadWorld } from "./test-fakes";
import { KNOWLEDGE_CONTENT_TYPES, looksLikePdf, safeFileName } from "./upload";

const state = vi.hoisted(() => ({ userId: null as string | null, world: null as unknown as UploadWorld }));

vi.mock("../../../../../../lib/projects/session", () => ({ currentUserId: async () => state.userId }));
vi.mock("../../../../../../lib/supabase/owner", () => ({
  createOwnerClient: () => uploadClient(state.world, { kind: "owner", userId: state.userId }),
}));
vi.mock("../../../../../../lib/supabase/service", () => ({
  createServiceClient: () => uploadClient(state.world, { kind: "service" }),
}));

const route = await import("./route");

const FREE = "user_free";
const PRO = "user_pro";
const OTHER = "user_other";

const post = (projectId: string, body: unknown) =>
  route.POST(
    new Request(`https://app.example/api/projects/${projectId}/knowledge/upload-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: projectId }) },
  );
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; message: string } }).error;
const valid = { fileName: "Returns policy.pdf", sizeBytes: 120_000 };

let mine: { id: string };
let theirs: { id: string };

beforeEach(() => {
  state.world = createWorld();
  state.userId = FREE;
  addAccount(state.world.db, FREE, "free");
  addAccount(state.world.db, PRO, "pro");
  addAccount(state.world.db, OTHER, "pro");
  mine = addProject(state.world.db, FREE, "Mine");
  theirs = addProject(state.world.db, OTHER, "Theirs");
});
afterEach(() => vi.restoreAllMocks());

describe("POST /api/projects/:id/knowledge/upload-url", () => {
  test("201: reserves an uploading source and returns a signed upload URL for its key", async () => {
    const res = await post(mine.id, valid);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { source: Record<string, unknown>; uploadUrl: string };
    expect(body.source).toMatchObject({ projectId: mine.id, title: "Returns policy.pdf", type: "pdf", status: "uploading" });

    const [call] = state.world.rpcCalls;
    expect(call).toEqual({
      fn: "reserve_knowledge_source",
      args: {
        p_project_id: mine.id,
        p_title: "Returns policy.pdf",
        p_type: "pdf",
        p_storage_key: expect.any(String),
        p_source_limit: PLAN_LIMITS.free.knowledgeSources,
      },
    });
    const key = call!.args.p_storage_key as string;
    // <projectId>/<random id>/<safe name>
    expect(key).toMatch(new RegExp(`^${mine.id}/[0-9a-f-]{36}/Returns-policy\\.pdf$`));
    expect(state.world.signedKeys).toEqual([key]);
    expect(body.uploadUrl).toContain("/object/upload/sign/knowledge/");
    expect(body.uploadUrl).not.toContain("/object/public/");
  });

  test.each([
    ["notes.md", "md"],
    ["notes.TXT", "txt"],
  ])("%s is reserved as %s", async (fileName, type) => {
    await post(mine.id, { fileName, sizeBytes: 10 });
    expect(state.world.rpcCalls[0]!.args.p_type).toBe(type);
  });

  test("each upload gets its own key, even with the same name", async () => {
    state.userId = PRO;
    const pro = addProject(state.world.db, PRO, "Pro");
    await post(pro.id, valid);
    await post(pro.id, valid);
    const [a, b] = state.world.signedKeys;
    expect(a).not.toBe(b);
  });

  test.each([
    ["declared size over 10 MB", { fileName: "big.pdf", sizeBytes: MAX_KNOWLEDGE_FILE_BYTES + 1 }],
    ["zero size", { fileName: "a.pdf", sizeBytes: 0 }],
    ["wrong extension", { fileName: "photo.png", sizeBytes: 10 }],
    ["no extension", { fileName: "README", sizeBytes: 10 }],
    ["only an extension", { fileName: ".pdf", sizeBytes: 10 }],
    ["missing size", { fileName: "a.pdf" }],
    ["not JSON", "nope"],
  ])("%s: 400, nothing reserved or signed", async (_name, body) => {
    const res = await post(mine.id, body);
    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe("invalid_input");
    expect(state.world.rpcCalls).toEqual([]);
    expect(state.world.signedKeys).toEqual([]);
  });

  test("exactly 10 MB declared is accepted", async () => {
    expect((await post(mine.id, { fileName: "a.pdf", sizeBytes: MAX_KNOWLEDGE_FILE_BYTES })).status).toBe(201);
  });

  test("signed out: 401", async () => {
    state.userId = null;
    const res = await post(mine.id, valid);
    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe("unauthorized");
  });

  test("another owner's project: 404, nothing reserved", async () => {
    const res = await post(theirs.id, valid);
    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe("not_found");
    expect(state.world.rpcCalls).toEqual([]);
    expect(state.world.signedKeys).toEqual([]);
  });

  test("a malformed project id: 400", async () => {
    expect((await post("nope", valid)).status).toBe(400);
  });

  test("Free: the 4th source gets 402, with no URL signed", async () => {
    for (let i = 0; i < 3; i++) expect((await post(mine.id, valid)).status).toBe(201);
    const res = await post(mine.id, valid);
    expect(res.status).toBe(402);
    expect(await errorOf(res)).toEqual({
      code: "plan_limit_reached",
      message: "Your plan allows 3 knowledge sources per project. Upgrade or delete one to add another.",
    });
    expect(state.world.signedKeys).toHaveLength(3);
  });

  test("Pro: the 26th source gets 402", async () => {
    state.userId = PRO;
    const pro = addProject(state.world.db, PRO, "Pro");
    for (let i = 0; i < 25; i++) expect((await post(pro.id, valid)).status).toBe(201);
    expect((await post(pro.id, valid)).status).toBe(402);
  });

  test("the plan comes from the database, never the request", async () => {
    for (let i = 0; i < 3; i++) await post(mine.id, valid);
    expect((await post(mine.id, { ...valid, plan: "pro", sourceLimit: 25 })).status).toBe(402);
  });

  test("if signing fails, the reservation is given back and the answer is 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.world.failSigning = true;
    const res = await post(mine.id, valid);
    expect(res.status).toBe(500);
    expect(await errorOf(res)).toEqual({ code: "internal_error", message: "Something went wrong. Try again." });
    expect(state.world.sources).toEqual([]);
  });
});

describe("upload helpers", () => {
  test.each([
    ["Returns policy.pdf", "pdf", "Returns-policy.pdf"],
    ["../../etc/passwd.txt", "txt", "etc-passwd.txt"],
    ["Café menu (2026).md", "md", "Cafe-menu-2026.md"],
    ["日本語.pdf", "pdf", "file.pdf"],
    ["a/b\\c.pdf", "pdf", "a-b-c.pdf"],
    [`${"x".repeat(300)}.pdf`, "pdf", `${"x".repeat(96)}.pdf`],
  ] as const)("safeFileName(%j) is %j", (name, type, expected) => {
    const safe = safeFileName(name, type);
    expect(safe).toBe(expected);
    expect(safe).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(safe.length).toBeLessThanOrEqual(100);
  });

  test("the Content-Type for each type comes from the extension, never the browser", () => {
    expect(KNOWLEDGE_CONTENT_TYPES).toEqual({ pdf: "application/pdf", md: "text/markdown", txt: "text/plain" });
  });

  test("looksLikePdf checks the %PDF- magic bytes", () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(looksLikePdf(enc("%PDF-1.7\n…"))).toBe(true);
    expect(looksLikePdf(enc("%PDF"))).toBe(false);
    expect(looksLikePdf(enc("<html>%PDF-"))).toBe(false);
    expect(looksLikePdf(new Uint8Array())).toBe(false);
  });
});
