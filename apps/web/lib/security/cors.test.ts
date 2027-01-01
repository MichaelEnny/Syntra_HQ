import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, test, vi } from "vitest";

/**
 * CORS rule (`docs/project.md` §9): public widget routes allow any origin, no other route
 * sends Access-Control-Allow-Origin. This walks every route under app/api and calls each
 * handler from a foreign origin. No user is signed in and nothing reaches the network.
 */

vi.mock("server-only", () => ({}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: null, getToken: async () => null }),
  clerkClient: async () => {
    throw new Error("no Clerk in tests");
  },
}));
vi.mock("../arcjet/protect", async (original) => ({
  ...(await original<typeof import("../arcjet/protect")>()),
  protectConfig: async () => ({ allowed: true }),
  protectChat: async () => ({ allowed: true }),
}));
vi.mock("../supabase/service", () => ({
  createServiceClient: () => {
    throw new Error("no database in tests");
  },
}));

const API_DIR = join(__dirname, "../../app/api");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return entry.name === "route.ts" ? [path] : [];
  });
}

/** `app/api/projects/[id]/route.ts` → `/api/projects/[id]`. */
const routePath = (file: string) => `/api/${relative(API_DIR, file).split(sep).slice(0, -1).join("/")}`;

const routes = routeFiles(API_DIR).map((file) => ({ file, path: routePath(file) })).sort((a, b) => a.path.localeCompare(b.path));
const isWidget = (path: string) => path.startsWith("/api/widget/");

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Response | Promise<Response>;

async function call(file: string, method: string): Promise<Response> {
  const mod = (await import(file)) as Record<string, Handler>;
  const handler = mod[method]!;
  const request = new Request(`https://app.example${routePath(file)}`, {
    method,
    headers: { Origin: "https://other-site.example", "Content-Type": "application/json" },
    body: method === "GET" || method === "OPTIONS" ? undefined : "{}",
  });
  return handler(request, { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000001" }) });
}

async function exported(file: string) {
  const mod = (await import(file)) as Record<string, unknown>;
  return METHODS.filter((m) => typeof mod[m] === "function");
}

describe("CORS walk", () => {
  test("finds the routes", () => {
    expect(routes.map((r) => r.path)).toEqual(
      expect.arrayContaining(["/api/projects", "/api/widget/chat", "/api/widget/config", "/api/clerk/webhook"]),
    );
    expect(routes.filter((r) => isWidget(r.path)).length).toBeGreaterThan(0);
  });

  describe.each(routes.filter((r) => isWidget(r.path)))("$path (widget)", ({ file }) => {
    test("answers OPTIONS with Access-Control-Allow-Origin: *", async () => {
      expect(await exported(file)).toContain("OPTIONS");
      const res = await call(file, "OPTIONS");
      expect(res.status).toBeLessThan(300);
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    });

    test("every method sends Access-Control-Allow-Origin: *, errors included", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      for (const method of await exported(file)) {
        const res = await call(file, method);
        expect(res.headers.get("access-control-allow-origin"), method).toBe("*");
      }
    });
  });

  describe.each(routes.filter((r) => !isWidget(r.path)))("$path", ({ file }) => {
    test("exports no OPTIONS handler and sends no Access-Control-Allow-Origin", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const methods = await exported(file);
      expect(methods).not.toContain("OPTIONS");
      expect(methods.length).toBeGreaterThan(0);
      for (const method of methods) {
        const res = await call(file, method);
        expect(res.headers.get("access-control-allow-origin"), method).toBeNull();
      }
    });
  });
});
