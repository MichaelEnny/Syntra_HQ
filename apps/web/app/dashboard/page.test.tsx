import type { Project } from "@repo/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getCurrentAccount = vi.fn();
const listProjects = vi.fn();
const ownerClient = { owner: true };

vi.mock("../../lib/accounts/current", () => ({ getCurrentAccount: () => getCurrentAccount() }));
vi.mock("../../lib/projects/projects", () => ({ listProjects: (client: unknown) => listProjects(client) }));
vi.mock("../../lib/supabase/owner", () => ({ createOwnerClient: () => ownerClient }));

const { default: ProjectsPage } = await import("./page");

const project: Project = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Acme site",
  publicKey: "pk_abc",
  ownerId: "user_owner",
  messagesUsed: 0,
  periodStart: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-31T10:00:00.000Z",
};

beforeEach(() => {
  getCurrentAccount.mockReset().mockResolvedValue({ plan: "free" });
  listProjects.mockReset();
});

describe("dashboard projects page", () => {
  test("lists the owner's projects, read through the owner client", async () => {
    listProjects.mockResolvedValue([project]);
    const html = renderToStaticMarkup(await ProjectsPage());
    expect(listProjects).toHaveBeenCalledWith(ownerClient);
    expect(html).toContain("Acme site");
    expect(html).toContain('href="/dashboard/projects/00000000-0000-4000-8000-000000000001/install"');
  });

  test("no projects: the empty state", async () => {
    listProjects.mockResolvedValue([]);
    expect(renderToStaticMarkup(await ProjectsPage())).toContain("No projects yet");
  });

  test("a failed read throws to the dashboard error page", async () => {
    listProjects.mockRejectedValue(new Error("db down"));
    await expect(ProjectsPage()).rejects.toThrow("db down");
  });
});
