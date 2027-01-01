// @vitest-environment jsdom
import type { Plan, Project } from "@repo/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ProjectsManager } from "./ProjectsManager";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const project = (over: Partial<Project> = {}): Project => ({
  id: "00000000-0000-4000-8000-000000000001",
  name: "Acme site",
  publicKey: "pk_abc",
  ownerId: "user_owner",
  messagesUsed: 0,
  periodStart: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-12-31T10:00:00.000Z",
  ...over,
});

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const NOW = "2026-12-31T22:30:00.000Z";
function render(plan: Plan, projects: Project[], now = NOW) {
  act(() => root.render(<ProjectsManager plan={plan} initialProjects={projects} now={now} />));
}
const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const byText = (tag: string, text: string) =>
  [...container.querySelectorAll<HTMLElement>(tag)].find((el) => el.textContent === text);
const click = async (el: HTMLElement | undefined) => {
  expect(el).toBeDefined();
  await act(async () => el!.click());
};
function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const submit = async (form: HTMLFormElement) => {
  await act(async () => form.requestSubmit());
};

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("ProjectsManager", () => {
  test("each project: this month's usage against the plan, and links to Conversations, Knowledge, Install and Customize", () => {
    render("free", [project({ messagesUsed: 37 })]);
    expect(container.textContent).toContain("37 / 100 messages this month");
    expect(container.textContent).not.toContain("quota message");
    const id = "00000000-0000-4000-8000-000000000001";
    expect(byText("a", "Conversations")!.getAttribute("href")).toBe(`/dashboard/projects/${id}/conversations`);
    expect(byText("a", "Knowledge")!.getAttribute("href")).toBe(`/dashboard/projects/${id}/knowledge`);
    expect(byText("a", "Customize")!.getAttribute("href")).toBe(`/dashboard/projects/${id}/customize`);
    expect([...container.querySelectorAll("li a")].map((a) => a.textContent)).toEqual([
      "Conversations",
      "Knowledge",
      "Install",
      "Customize",
    ]);
  });

  test("usage uses the Pro limit for a Pro owner", () => {
    render("pro", [project({ messagesUsed: 1234 })]);
    expect(container.textContent).toContain("1,234 / 2,000 messages this month");
  });

  test("a count from last month shows 0 (consume_message resets it lazily)", () => {
    render("free", [project({ messagesUsed: 80, periodStart: "2026-11-01T00:00:00.000Z" })]);
    expect(container.textContent).toContain("0 / 100 messages this month");
  });

  test("at the limit: the quota note with the reset date", () => {
    render("free", [project({ messagesUsed: 100 })]);
    expect(container.textContent).toContain("100 / 100 messages this month");
    expect(container.textContent).toContain("The widget is showing the quota message until January 1, 2027.");
  });

  test("a newly created project starts at 0 / limit", async () => {
    render("free", []);
    fetchMock.mockResolvedValueOnce(json(201, { project: project({ id: "00000000-0000-4000-8000-000000000002", periodStart: NOW }) }));
    type(container.querySelector("input")!, "New site");
    await submit(container.querySelector("form")!);
    expect(container.textContent).toContain("0 / 100 messages this month");
  });

  test("no projects: the empty state with a create prompt", () => {
    render("free", []);
    expect(container.textContent).toContain("No projects yet");
    expect(container.querySelector("input")).not.toBeNull();
  });

  test("lists name, created date and a link to the Install page; names render as text", () => {
    render("free", [project({ name: "<img src=x onerror=alert(1)>" })]);
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("Created Dec 31, 2026");
    expect(byText("a", "Install")!.getAttribute("href")).toBe(
      "/dashboard/projects/00000000-0000-4000-8000-000000000001/install",
    );
  });

  test("create: POSTs the trimmed name and shows the new project", async () => {
    render("free", []);
    fetchMock.mockResolvedValue(json(201, { project: project({ name: "New one" }) }));
    type(container.querySelector("input")!, "  New one  ");
    await submit(container.querySelector("form")!);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "New one" }) }),
    );
    expect(container.textContent).toContain("New one");
    expect(container.textContent).not.toContain("No projects yet");
    expect(container.querySelector("input")!.value).toBe("");
  });

  test("create: an empty name is refused without a request", async () => {
    render("free", []);
    await submit(container.querySelector("form")!);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Enter a name.");
  });

  test.each([
    ["free", "Your plan allows 1 project."],
    ["pro", "Your plan allows 5 projects."],
  ] as const)("create on %s: 402 shows the limit message, not an error", async (plan, message) => {
    render(plan, [project()]);
    fetchMock.mockResolvedValue(json(402, { error: { code: "plan_limit_reached", message: "Server text" } }));
    type(container.querySelector("input")!, "Second");
    await submit(container.querySelector("form")!);
    const status = container.querySelector('[role="status"]')!;
    expect(status.textContent).toContain(message);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(container.textContent).not.toContain("Server text");
    expect(byText("button", "Upgrade")).toBeUndefined();
    expect(container.querySelectorAll("li")).toHaveLength(1);
  });

  test("create: another error shows the server's message", async () => {
    render("free", []);
    fetchMock.mockResolvedValue(json(500, { error: { code: "internal_error", message: "Something went wrong." } }));
    type(container.querySelector("input")!, "X");
    await submit(container.querySelector("form")!);
    expect(container.textContent).toContain("Something went wrong.");
  });

  test("create: a network failure shows a connection message", async () => {
    render("free", []);
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    type(container.querySelector("input")!, "X");
    await submit(container.querySelector("form")!);
    expect(container.textContent).toContain("Couldn’t reach the server");
  });

  test("rename inline: PATCHes and shows the new name", async () => {
    render("free", [project()]);
    await click(byText("button", "Rename"));
    const input = container.querySelector<HTMLInputElement>("li input")!;
    expect(input.value).toBe("Acme site");
    fetchMock.mockResolvedValue(json(200, { project: project({ name: "Renamed" }) }));
    type(input, "Renamed");
    await submit(container.querySelector("li form")!);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects/00000000-0000-4000-8000-000000000001",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ name: "Renamed" }) }),
    );
    expect(container.querySelector("li h2")!.textContent).toBe("Renamed");
  });

  test("rename: Cancel keeps the old name with no request", async () => {
    render("free", [project()]);
    await click(byText("button", "Rename"));
    type(container.querySelector<HTMLInputElement>("li input")!, "Other");
    await click(byText("button", "Cancel"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector("li h2")!.textContent).toBe("Acme site");
  });

  test("delete asks first, naming the project and what goes with it; no request until confirmed", async () => {
    render("free", [project()]);
    await click(byText("button", "Delete"));
    const dialog = container.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain("“Acme site”");
    expect(dialog.textContent).toContain("knowledge");
    expect(dialog.textContent).toContain("conversations");
    expect(fetchMock).not.toHaveBeenCalled();

    await click(byText("button", "Cancel"));
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("confirmed delete: DELETEs, removes the row, and the empty state returns", async () => {
    render("free", [project()]);
    await click(byText("button", "Delete"));
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await click(byText("button", "Delete project"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/projects/00000000-0000-4000-8000-000000000001",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(container.querySelector("li")).toBeNull();
    expect(container.textContent).toContain("No projects yet");
  });

  test("a failed delete keeps the row and shows the error", async () => {
    render("free", [project()]);
    await click(byText("button", "Delete"));
    fetchMock.mockResolvedValue(json(404, { error: { code: "not_found", message: "Project not found." } }));
    await click(byText("button", "Delete project"));
    expect(container.querySelector("li")).not.toBeNull();
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("Project not found.");
  });
});
