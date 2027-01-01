import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as shared from "@repo/shared";
import { describe, expect, test } from "vitest";
import { routeKind } from "../auth/routes";
import {
  ALLOWED_PUBLIC_ENV,
  REPO_ROOT,
  forbiddenFields,
  handlersWithoutSessionCheck,
  htmlSinks,
  messageListenersWithoutOriginCheck,
  planGatesWithoutDatabaseRead,
  publicEnvNames,
  secretKeyReaders,
  secretLookingPublicNames,
  secretReadersWithoutServerOnly,
  secretsInBrowserCode,
  serviceClientBeforeOwnership,
  serviceClientImporters,
  sourceFiles,
  wildcardPostMessages,
  withoutComments,
  type SourceFile,
} from "./audit";

/**
 * Guards for the §9 security rules (`docs/project.md`). Each guard runs on the real source and
 * on a small broken sample, so it's known to fail when its rule is broken.
 * The RLS and grant guards live in packages/db; the CORS walk in cors.test.ts.
 */

const WEB = sourceFiles("apps/web");
const WIDGET = sourceFiles("apps/widget");
const ALL_APP_CODE = [...WEB, ...WIDGET];
const EVERYTHING = sourceFiles("apps", "packages");

const sample = (path: string, text: string): SourceFile => ({ path, text });
const byPath = (path: string) => WEB.find((f) => f.path === path)!;

/** `app/api/projects/[id]/route.ts` → `/api/projects/[id]`. */
const routePath = (path: string) => path.replace(/^apps\/web\/app/, "").replace(/\/route\.ts$/, "");
const API_ROUTES = WEB.filter((f) => /^apps\/web\/app\/api\/.+\/route\.ts$/.test(f.path));
const OWNER_ROUTES = API_ROUTES.filter((f) => routeKind(routePath(f.path)) === "owner-api");

describe("Secrets: SUPABASE_SECRET_KEY and the service client", () => {
  test("only lib/supabase/service.ts reads SUPABASE_SECRET_KEY", () => {
    expect(secretKeyReaders(EVERYTHING)).toEqual([]);
  });

  test("service.ts is server-only", () => {
    expect(withoutComments(byPath("apps/web/lib/supabase/service.ts"))).toMatch(/^import "server-only";/);
  });

  test("the service client is imported only where it was reviewed", () => {
    // Each entry was checked in the P6H-T03 audit (see the PR). A new importer fails this test
    // until someone reviews it and adds it, with the reason, here.
    const reviewed = [
      // Owner routes: ownership (or the session user ID) is checked first; see the next guard.
      "apps/web/app/api/knowledge/[id]/route.ts",
      "apps/web/app/api/projects/[id]/config/route.ts",
      "apps/web/app/api/projects/[id]/knowledge/finalize/route.ts",
      "apps/web/app/api/projects/[id]/knowledge/route.ts",
      "apps/web/app/api/projects/[id]/knowledge/upload-url/route.ts",
      "apps/web/app/api/projects/[id]/route.ts",
      "apps/web/app/api/projects/route.ts",
      // System route: the Clerk signature is verified first.
      "apps/web/app/api/clerk/webhook/route.ts",
      // Public routes: the project is resolved from the public key only.
      "apps/web/app/api/widget/chat/route.ts",
      "apps/web/app/api/widget/config/route.ts",
      "apps/web/lib/embed/config.ts",
      // ensureAccount, keyed by the Clerk session's user ID.
      "apps/web/lib/accounts/current.ts",
    ];
    expect(serviceClientImporters(WEB).sort()).toEqual(reviewed.sort());
  });

  test("the guards fail on a broken sample", () => {
    const leak = sample("apps/web/lib/foo.ts", 'const key = process.env.SUPABASE_SECRET_KEY;\nimport { createServiceClient } from "../supabase/service";');
    expect(secretKeyReaders([leak])).toEqual(["apps/web/lib/foo.ts"]);
    expect(serviceClientImporters([leak])).toEqual(["apps/web/lib/foo.ts"]);
    // A comment naming the variable is not a read.
    expect(secretKeyReaders([sample("apps/web/lib/bar.ts", "// never read SUPABASE_SECRET_KEY here")])).toEqual([]);
  });
});

describe("Secrets: no secret in NEXT_PUBLIC_* or browser code", () => {
  const envExample = readFileSync(join(REPO_ROOT, ".env.example"), "utf8");
  const names = publicEnvNames([envExample, ...EVERYTHING.map((f) => withoutComments(f))]).filter((n) => n !== "NEXT_PUBLIC_");

  test("every NEXT_PUBLIC_ variable is one §11 lists as public", () => {
    expect(names.filter((n) => !ALLOWED_PUBLIC_ENV.includes(n))).toEqual([]);
  });

  test("no NEXT_PUBLIC_ name looks like a secret", () => {
    expect(secretLookingPublicNames(names)).toEqual([]);
  });

  test("no server secret is named in a client component or the widget", () => {
    expect(secretsInBrowserCode(ALL_APP_CODE)).toEqual([]);
  });

  test("every module that reads a server secret is server-only", () => {
    expect(secretReadersWithoutServerOnly(EVERYTHING)).toEqual([]);
  });

  test("the guards fail on a broken sample", () => {
    expect(secretReadersWithoutServerOnly([sample("apps/web/lib/ai/x.ts", "const key = process.env.OPENAI_API_KEY;")])).toEqual([
      "apps/web/lib/ai/x.ts",
    ]);
    expect(secretReadersWithoutServerOnly([sample("apps/web/app/api/x/route.ts", "process.env.OPENAI_API_KEY")])).toEqual([]);
    expect(secretLookingPublicNames(["NEXT_PUBLIC_OPENAI_API_KEY", "NEXT_PUBLIC_CLERK_SECRET", "NEXT_PUBLIC_APP_URL"])).toEqual([
      "NEXT_PUBLIC_OPENAI_API_KEY",
      "NEXT_PUBLIC_CLERK_SECRET",
    ]);
    const client = sample("apps/web/components/x/Leak.tsx", '"use client";\nconst k = process.env.OPENAI_API_KEY;');
    expect(secretsInBrowserCode([client])).toEqual(["apps/web/components/x/Leak.tsx: OPENAI_API_KEY"]);
    expect(secretsInBrowserCode([sample("apps/widget/src/x.ts", "ARCJET_KEY")])).toEqual(["apps/widget/src/x.ts: ARCJET_KEY"]);
  });
});

describe("Tenant leak: owner routes", () => {
  test("finds the owner routes", () => {
    expect(OWNER_ROUTES.length).toBeGreaterThanOrEqual(9);
  });

  test.each(OWNER_ROUTES.map((f) => [routePath(f.path), f]))("%s: every handler checks the session first", (_path, file) => {
    expect(handlersWithoutSessionCheck(file)).toEqual([]);
  });

  /** Handlers that create the service client without `getOwnedProject` first, and why that's safe. */
  const SERVICE_EXCEPTIONS: Record<string, string[]> = {
    // No project exists yet: the service client only runs ensureAccount and create_project,
    // both keyed by the session's user ID.
    "/api/projects": ["POST"],
    // Ownership is checked by reading the source through the owner client (RLS) first; the
    // test below checks that order.
    "/api/knowledge/[id]": ["DELETE"],
  };

  test.each(OWNER_ROUTES.map((f) => [routePath(f.path), f]))("%s: the service client comes after the ownership check", (path, file) => {
    expect(serviceClientBeforeOwnership(file, SERVICE_EXCEPTIONS[path] ?? [])).toEqual([]);
  });

  test("/api/knowledge/[id] DELETE reads the source through the owner client before the service client", () => {
    const t = withoutComments(byPath("apps/web/app/api/knowledge/[id]/route.ts"));
    const ownerRead = t.search(/createOwnerClient\(\)\s*\.from\("knowledge_sources"\)/);
    expect(ownerRead).toBeGreaterThan(-1);
    expect(ownerRead).toBeLessThan(t.indexOf("createServiceClient()"));
  });

  test("/api/projects POST uses the service client only for the account and create_project", () => {
    const t = withoutComments(byPath("apps/web/app/api/projects/route.ts"));
    expect(t.match(/\bservice\b(?=\s*,)/g)?.length).toBe(2); // ensureAccount(service, …), createProject(service, …)
    expect(t).toMatch(/ensureAccount\(service, userId\)/);
    expect(t).toMatch(/createProject\(service, userId,/);
  });

  test("the guards fail on a broken sample", () => {
    const noSession = sample(
      "apps/web/app/api/x/route.ts",
      "export async function GET() { const rows = await listProjects(createOwnerClient()); if (!(await currentUserId())) return unauthorized(); return Response.json(rows); }",
    );
    expect(handlersWithoutSessionCheck(noSession)).toEqual(["GET"]);
    const serviceFirst = sample(
      "apps/web/app/api/x/route.ts",
      "export async function DELETE() { if (!(await currentUserId())) return unauthorized(); const s = createServiceClient(); await getOwnedProject(createOwnerClient(), id); }",
    );
    expect(serviceClientBeforeOwnership(serviceFirst)).toEqual(["DELETE"]);
    const serviceNoCheck = sample(
      "apps/web/app/api/x/route.ts",
      "export async function POST() { const userId = await currentUserId(); if (!userId) return unauthorized(); createServiceClient(); }",
    );
    expect(serviceClientBeforeOwnership(serviceNoCheck)).toEqual(["POST"]);
  });
});

/** A zod schema, as far as this test needs one. */
interface JsonSchemaSource {
  toJSONSchema(options?: { unrepresentable?: "any" }): unknown;
}
const isSchema = (value: unknown): value is JsonSchemaSource =>
  typeof value === "object" && value !== null && typeof (value as Partial<JsonSchemaSource>).toJSONSchema === "function";

describe("Plan bypass: the server decides the plan", () => {
  // Routes and server pages decide. Helpers in lib/ and components/ take the plan as a
  // parameter (display or pure math), and client components only display what they're given.
  const serverCode = WEB.filter((f) => f.path.startsWith("apps/web/app/") && !/^\s*["']use client["']/.test(withoutComments(f)));

  test("routes and server pages that gate on the plan read it from the database", () => {
    expect(serverCode.length).toBeGreaterThan(20);
    expect(planGatesWithoutDatabaseRead(serverCode, [])).toEqual([]);
  });

  test("no request schema lets a client send the plan, an owner, a user or a project id", () => {
    const schemas: [string, JsonSchemaSource][] = [];
    for (const [name, value] of Object.entries(shared) as [string, unknown][]) {
      if (/(Body|Query|Params)Schema$/.test(name) && isSchema(value)) schemas.push([name, value]);
    }
    expect(schemas.length).toBeGreaterThan(10);
    const found = schemas.flatMap(([name, schema]) =>
      forbiddenFields(schema.toJSONSchema({ unrepresentable: "any" })).map((field) => `${name}.${field}`),
    );
    expect(found).toEqual([]);
  });

  test("the guards fail on a broken sample", () => {
    const gate = sample(
      "apps/web/app/api/x/route.ts",
      'const plan = body.plan; if (plan !== "pro") return errorResponse("plan_required", "Pro only");',
    );
    expect(planGatesWithoutDatabaseRead([gate], [])).toEqual(["apps/web/app/api/x/route.ts"]);
    const ok = sample("apps/web/app/api/y/route.ts", 'const plan = await readPlan(owner); if (plan !== "pro") return errorResponse("plan_required", "x");');
    expect(planGatesWithoutDatabaseRead([ok], [])).toEqual([]);
    const withPlan = shared.createProjectBodySchema.extend({ plan: shared.createProjectBodySchema.shape.name });
    expect(forbiddenFields(withPlan.toJSONSchema())).toEqual(["plan"]);
  });
});

describe("XSS: visitor messages and bot replies render as text", () => {
  test("no raw-HTML sink in apps/web or apps/widget", () => {
    expect(htmlSinks(ALL_APP_CODE)).toEqual([]);
  });

  test("the guard fails on a broken sample", () => {
    const bad = [
      sample("apps/web/components/a.tsx", "<p dangerouslySetInnerHTML={{ __html: reply }} />"),
      sample("apps/widget/src/b.ts", "el.innerHTML = message;"),
      sample("apps/widget/src/c.ts", "el.insertAdjacentHTML('beforeend', reply);"),
    ];
    expect(htmlSinks(bad)).toEqual([
      "apps/web/components/a.tsx: dangerouslySetInnerHTML",
      "apps/widget/src/b.ts: innerHTML =",
      "apps/widget/src/c.ts: insertAdjacentHTML",
    ]);
    // Reading innerHTML, or a comparison, is not a sink.
    expect(htmlSinks([sample("apps/web/x.ts", "if (el.innerHTML === '') {}")])).toEqual([]);
  });
});

describe("postMessage: no '*' target, origin checked on every listener", () => {
  test("no postMessage call targets '*'", () => {
    expect(wildcardPostMessages(ALL_APP_CODE)).toEqual([]);
  });

  test("every message listener checks the origin", () => {
    expect(messageListenersWithoutOriginCheck(ALL_APP_CODE)).toEqual([]);
  });

  test("the guards fail on a broken sample", () => {
    expect(wildcardPostMessages([sample("apps/widget/src/a.ts", 'frame.contentWindow.postMessage(data, "*");')])).toEqual([
      'apps/widget/src/a.ts: frame.contentWindow.postMessage(data, "*")',
    ]);
    const listener = sample("apps/widget/src/b.ts", 'window.addEventListener("message", (event) => handle(event.data));');
    expect(messageListenersWithoutOriginCheck([listener])).toEqual(["apps/widget/src/b.ts"]);
  });
});
