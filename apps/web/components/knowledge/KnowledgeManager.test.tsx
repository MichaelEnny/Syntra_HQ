// @vitest-environment jsdom
import type { KnowledgeSource } from "@repo/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const { KnowledgeManager, REFRESH_MS } = await import("./KnowledgeManager");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PROJECT = "00000000-0000-4000-8000-000000000001";
const source = (over: Partial<KnowledgeSource> = {}): KnowledgeSource => ({
  id: "00000000-0000-4000-9000-000000000001",
  projectId: PROJECT,
  title: "Returns policy",
  type: "text",
  status: "ready",
  createdAt: "2026-12-31T10:00:00.000Z",
  ...over,
});

/** A fake XHR: records the PUT and answers with `xhrStatus`, after reporting progress. */
const xhrLog: { method: string; url: string; headers: Record<string, string>; body: unknown }[] = [];
let xhrStatus = 200;
class FakeXhr {
  status = 0;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  private entry = { method: "", url: "", headers: {} as Record<string, string>, body: null as unknown };
  open(method: string, url: string) {
    Object.assign(this.entry, { method, url });
  }
  setRequestHeader(name: string, value: string) {
    this.entry.headers[name] = value;
  }
  send(body: unknown) {
    this.entry.body = body;
    xhrLog.push(this.entry);
    queueMicrotask(() => {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
      if (xhrStatus === 0) return this.onerror?.();
      this.status = xhrStatus;
      this.onload?.();
    });
  }
}

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const render = (sources: KnowledgeSource[], plan: "free" | "pro" = "free") =>
  act(() => root.render(<KnowledgeManager projectId={PROJECT} plan={plan} sources={sources} />));
const byText = (tag: string, text: string) =>
  [...container.querySelectorAll<HTMLElement>(tag)].find((el) => el.textContent === text);
const click = async (el: HTMLElement | undefined) => {
  expect(el, "element").toBeDefined();
  await act(async () => el!.click());
};
function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  act(() => {
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function pick(file: File) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });
}
const calls = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit).method} ${url as string}`);

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  xhrLog.length = 0;
  xhrStatus = 200;
  refresh.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("sources list", () => {
  test("no sources: the empty state", () => {
    render([]);
    expect(container.textContent).toContain("No knowledge yet");
  });

  test("shows title, type, status and date; uploading shows as Processing; titles render as text", () => {
    render([
      source({ title: "<b>bold</b>", status: "ready" }),
      source({ id: "s2", title: "Guide", type: "pdf", status: "uploading", createdAt: new Date().toISOString() }),
      source({ id: "s3", title: "Broken", type: "md", status: "failed" }),
    ]);
    const rows = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(rows[0]).toContain("<b>bold</b>");
    expect(container.querySelector("li b")).toBeNull();
    expect(rows[0]).toContain("Pasted text · Added Dec 31, 2026");
    expect(rows[0]).toContain("Ready");
    expect(rows[1]).toContain("PDF");
    expect(rows[1]).toContain("Processing");
    expect(rows[1]).not.toContain("uploading");
    expect(rows[2]).toContain("Markdown");
    expect(rows[2]).toContain("Failed");
  });

  test("while a source is processing, the list refreshes every few seconds", () => {
    vi.useFakeTimers();
    render([source({ status: "processing" })]);
    act(() => vi.advanceTimersByTime(REFRESH_MS * 3));
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  test("it stops refreshing once nothing is processing", () => {
    vi.useFakeTimers();
    render([source({ status: "processing" })]);
    act(() => vi.advanceTimersByTime(REFRESH_MS));
    render([source({ status: "ready" })]);
    act(() => vi.advanceTimersByTime(REFRESH_MS * 5));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("an upload abandoned over 2 hours ago shows Failed with the hint, and the list doesn't poll for it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-31T12:00:00.000Z"));
    render([source({ status: "uploading", type: "pdf", createdAt: "2026-12-31T09:59:00.000Z" })]);
    const row = container.querySelector("li")!.textContent;
    expect(row).toContain("Failed");
    expect(row).toContain("Upload didn’t finish. Delete it and upload again.");
    expect(row).not.toContain("Processing");
    expect(container.textContent).not.toContain("this list updates by itself");
    act(() => vi.advanceTimersByTime(REFRESH_MS * 5));
    expect(refresh).not.toHaveBeenCalled();
  });

  test("a recent upload still shows Processing and polls", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-31T12:00:00.000Z"));
    render([source({ status: "uploading", type: "pdf", createdAt: "2026-12-31T10:01:00.000Z" })]);
    expect(container.querySelector("li")!.textContent).toContain("Processing");
    act(() => vi.advanceTimersByTime(REFRESH_MS));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  test("with nothing processing it never refreshes on its own", () => {
    vi.useFakeTimers();
    render([source({ status: "ready" }), source({ id: "s2", status: "failed" })]);
    act(() => vi.advanceTimersByTime(REFRESH_MS * 5));
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("delete", () => {
  test("asks first, naming the source; nothing is sent until confirmed; Cancel closes", async () => {
    render([source()]);
    await click(byText("button", "Delete"));
    const dialog = container.querySelector('[role="alertdialog"]')!;
    expect(dialog.textContent).toContain("“Returns policy”");
    expect(fetchMock).not.toHaveBeenCalled();
    await click(byText("button", "Cancel"));
    expect(container.querySelector('[role="alertdialog"]')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("confirmed: DELETE /api/knowledge/:id, then the list refreshes", async () => {
    render([source()]);
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await click(byText("button", "Delete"));
    await click(byText("button", "Delete source"));
    expect(calls()).toEqual([`DELETE /api/knowledge/${source().id}`]);
    expect(refresh).toHaveBeenCalled();
  });

  test("a failed delete shows the error and keeps the row", async () => {
    render([source()]);
    fetchMock.mockResolvedValue(json(500, { error: { code: "internal_error", message: "Something went wrong. Try again." } }));
    await click(byText("button", "Delete"));
    await click(byText("button", "Delete source"));
    expect(container.querySelector('li [role="alert"]')!.textContent).toBe("Something went wrong. Try again.");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("paste", () => {
  const form = () => byText("h2", "Paste text")!.closest("form")!;

  test("posts the title and text, then refreshes", async () => {
    render([]);
    fetchMock.mockResolvedValue(json(201, { source: source({ status: "processing" }) }));
    type(form().querySelector("input")!, " Returns ");
    type(form().querySelector("textarea")!, " Refunds within 30 days. ");
    await act(async () => form().requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/projects/${PROJECT}/knowledge`,
      expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "Returns", text: "Refunds within 30 days." }) }),
    );
    expect(refresh).toHaveBeenCalled();
    expect(form().textContent).toContain("processing now");
  });

  test("blank fields send nothing", async () => {
    render([]);
    await act(async () => form().requestSubmit());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(form().textContent).toContain("Add a title and some text.");
  });

  test.each([
    ["free", "Your plan allows 3 sources per project."],
    ["pro", "Your plan allows 25 sources per project."],
  ] as const)("on %s, 402 shows the limit message, not an error", async (plan, message) => {
    render([], plan);
    fetchMock.mockResolvedValue(json(402, { error: { code: "plan_limit_reached", message: "server text" } }));
    type(form().querySelector("input")!, "T");
    type(form().querySelector("textarea")!, "x");
    await act(async () => form().requestSubmit());
    expect(form().querySelector('[role="status"]')!.textContent).toContain(message);
    expect(form().querySelector('[role="alert"]')).toBeNull();
    expect(form().textContent).not.toContain("server text");
  });
});

describe("upload", () => {
  const uploadCard = () => byText("h2", "Upload a file")!.parentElement!;
  const reserved = (over: Partial<KnowledgeSource> = {}) =>
    json(201, { source: source({ id: "src-1", type: "md", status: "uploading", ...over }), uploadUrl: "https://storage.test/upload/sign/knowledge/k?token=t" });

  test("a .docx is refused in the browser with a clear message, and nothing is sent", async () => {
    render([]);
    await pick(new File(["x"], "report.docx"));
    expect(uploadCard().querySelector('[role="alert"]')!.textContent).toBe("Use a PDF, Markdown (.md) or text (.txt) file.");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(xhrLog).toEqual([]);
  });

  test("upload-url → PUT with the Content-Type from the extension → finalize → refresh", async () => {
    render([]);
    fetchMock.mockResolvedValueOnce(reserved()).mockResolvedValueOnce(json(200, { source: source({ id: "src-1", status: "processing" }) }));
    // A browser that reports "" for .md files.
    const file = new File(["# FAQ"], "faq.md", { type: "" });
    await pick(file);

    expect(calls()).toEqual([`POST /api/projects/${PROJECT}/knowledge/upload-url`, `POST /api/projects/${PROJECT}/knowledge/finalize`]);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ fileName: "faq.md", sizeBytes: file.size });
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body as string)).toEqual({ sourceId: "src-1" });
    expect(xhrLog).toEqual([
      {
        method: "PUT",
        url: "https://storage.test/upload/sign/knowledge/k?token=t",
        headers: { "Content-Type": "text/markdown" },
        body: file,
      },
    ]);
    expect(refresh).toHaveBeenCalled();
    expect(uploadCard().textContent).toContain("processing now");
  });

  test("on the 4th source on Free, upload-url's 402 shows the limit message", async () => {
    render([]);
    fetchMock.mockResolvedValue(json(402, { error: { code: "plan_limit_reached", message: "server text" } }));
    await pick(new File(["x"], "doc.pdf"));
    expect(uploadCard().querySelector('[role="status"]')!.textContent).toContain("Your plan allows 3 sources per project.");
    expect(xhrLog).toEqual([]);
  });

  test("a failed PUT gives the reserved slot back and says so", async () => {
    render([]);
    xhrStatus = 0;
    fetchMock.mockResolvedValueOnce(reserved()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    await pick(new File(["x"], "faq.md"));
    expect(calls()).toEqual([`POST /api/projects/${PROJECT}/knowledge/upload-url`, "DELETE /api/knowledge/src-1"]);
    expect(uploadCard().querySelector('[role="alert"]')!.textContent).toContain("didn’t finish");
  });

  test("a refused file at finalize shows the server's reason", async () => {
    render([]);
    fetchMock
      .mockResolvedValueOnce(reserved({ type: "pdf" }))
      .mockResolvedValueOnce(json(400, { error: { code: "invalid_input", message: "The file isn't a valid PDF." } }));
    await pick(new File(["not a pdf"], "fake.pdf"));
    expect(uploadCard().querySelector('[role="alert"]')!.textContent).toBe("The file isn't a valid PDF.");
    expect(xhrLog[0]!.headers["Content-Type"]).toBe("application/pdf");
  });
});
