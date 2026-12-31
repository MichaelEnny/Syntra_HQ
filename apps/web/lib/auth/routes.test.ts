import { describe, expect, test } from "vitest";
import { routeKind } from "./routes";

describe("routeKind", () => {
  test.each([
    "/",
    "/design",
    "/embed",
    "/embed?key=pk_test",
    "/embed/anything",
    "/api/widget/config",
    "/api/widget/chat",
    "/api/clerk/webhook",
    "/api/posthog-config",
  ])("%s is public", (path) => {
    expect(routeKind(path.split("?")[0]!)).toBe("public");
  });

  test.each(["/sign-in", "/sign-in/factor-one", "/sign-up", "/sign-up/verify-email-address"])(
    "%s is a sign-in or sign-up page",
    (path) => {
      expect(routeKind(path)).toBe("auth");
    },
  );

  test.each(["/dashboard", "/dashboard/", "/dashboard/projects/123/knowledge"])("%s is a dashboard page", (path) => {
    expect(routeKind(path)).toBe("dashboard");
  });

  // Every owner route in docs/project.md §8.
  test.each([
    "/api/projects",
    "/api/projects/abc",
    "/api/projects/abc/knowledge",
    "/api/projects/abc/knowledge/upload-url",
    "/api/projects/abc/knowledge/finalize",
    "/api/knowledge/abc",
    "/api/projects/abc/conversations",
    "/api/conversations/abc",
    "/api/projects/abc/config",
  ])("%s is an owner API route", (path) => {
    expect(routeKind(path)).toBe("owner-api");
  });

  test("an unknown API route is protected by default", () => {
    expect(routeKind("/api/something-new")).toBe("owner-api");
    expect(routeKind("/api")).toBe("owner-api");
  });

  test("matches whole segments only", () => {
    expect(routeKind("/dashboards")).toBe("public");
    expect(routeKind("/sign-input")).toBe("public");
    expect(routeKind("/api/widgets")).toBe("owner-api");
    expect(routeKind("/api/clerk/webhook/extra")).toBe("owner-api");
    expect(routeKind("/api/posthog-config-x")).toBe("owner-api");
  });
});
