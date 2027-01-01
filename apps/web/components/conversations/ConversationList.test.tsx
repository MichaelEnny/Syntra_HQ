// @vitest-environment jsdom
import type { ConversationSummary, ListConversationsResponse } from "@repo/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ConversationList } from "./ConversationList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const PROJECT = "00000000-0000-4000-8000-000000000001";
const summary = (n: number, extra: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  projectId: PROJECT,
  visitorId: "00000000-0000-4000-8000-00000000ffff",
  createdAt: "2026-12-31T22:00:00+00:00",
  firstMessagePreview: `Question ${n}`,
  messageCount: 2,
  ...extra,
});

let container: HTMLDivElement;
let root: Root;
let urls: string[];
let responses: (() => Response)[];

beforeEach(() => {
  urls = [];
  responses = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      urls.push(url);
      const next = responses.shift();
      if (!next) throw new TypeError("Failed to fetch");
      return next();
    }),
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const render = (initial: ListConversationsResponse) =>
  act(() => root.render(<ConversationList projectId={PROJECT} initial={initial} />));
const items = () => [...container.querySelectorAll("li a")].map((a) => a.querySelector("span")!.textContent);
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLButtonElement | undefined;
async function click(label: string) {
  await act(async () => {
    button(label)!.click();
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("ConversationList", () => {
  test("empty: the empty state, no Load more", () => {
    render({ conversations: [], nextCursor: null });
    expect(container.textContent).toContain(
      "When a visitor chats with your widget, the conversation shows up here. Install the widget on your site to get the first one.",
    );
    expect(button("Load more")).toBeUndefined();
    expect(button("Refresh")).toBeDefined();
  });

  test("empty: links to Install, the next step", () => {
    render({ conversations: [], nextCursor: null });
    const link = [...container.querySelectorAll("a")].find((a) => a.textContent === "Install the widget");
    expect(link?.getAttribute("href")).toMatch(/\/dashboard\/projects\/[^/]+\/install$/);
  });

  test("each row: preview, count, time, and a link to its thread", () => {
    render({ conversations: [summary(1, { messageCount: 1 })], nextCursor: null });
    const link = container.querySelector("li a")!;
    expect(link.getAttribute("href")).toBe(`/dashboard/projects/${PROJECT}/conversations/${summary(1).id}`);
    expect(link.textContent).toContain("Question 1");
    expect(link.textContent).toContain("1 message");
    expect(link.querySelector("time")!.getAttribute("datetime")).toBe("2026-12-31T22:00:00+00:00");
  });

  test("previews render as text: <b>hi</b> shows the literal tags", () => {
    render({ conversations: [summary(1, { firstMessagePreview: '<b>hi</b><img src=x onerror="alert(1)">' })], nextCursor: null });
    expect(items()).toEqual(['<b>hi</b><img src=x onerror="alert(1)">']);
    expect(container.querySelector("li b, li img")).toBeNull();
  });

  test("Load more follows nextCursor and appends; it goes away on the last page", async () => {
    render({ conversations: [summary(1), summary(2)], nextCursor: "cur+1" });
    responses.push(() => Response.json({ conversations: [summary(3)], nextCursor: null }));
    await click("Load more");
    expect(urls).toEqual([`/api/projects/${PROJECT}/conversations?cursor=cur%2B1`]);
    expect(items()).toEqual(["Question 1", "Question 2", "Question 3"]);
    expect(button("Load more")).toBeUndefined();
  });

  test("Refresh reloads from the first page and replaces the list (a new chat appears)", async () => {
    render({ conversations: [summary(1)], nextCursor: null });
    responses.push(() => Response.json({ conversations: [summary(9, { firstMessagePreview: "New one" }), summary(1)], nextCursor: "c" }));
    await click("Refresh");
    expect(urls).toEqual([`/api/projects/${PROJECT}/conversations`]);
    expect(items()).toEqual(["New one", "Question 1"]);
    expect(button("Load more")).toBeDefined();
  });

  test("an error keeps the list and says so; the next try works", async () => {
    render({ conversations: [summary(1)], nextCursor: "c" });
    responses.push(() => Response.json({ error: { code: "internal_error", message: "x" } }, { status: 500 }));
    await click("Load more");
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("We couldn’t load more conversations. Try again.");
    expect(items()).toEqual(["Question 1"]);

    await click("Refresh"); // no response queued: a network error
    expect(container.querySelector('[role="alert"]')!.textContent).toBe("We couldn’t refresh the list. Try again.");

    responses.push(() => Response.json({ conversations: [summary(1), summary(2)], nextCursor: null }));
    await click("Refresh");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(items()).toEqual(["Question 1", "Question 2"]);
  });

  test("a conversation without a visitor message says so", () => {
    render({ conversations: [summary(1, { firstMessagePreview: "" })], nextCursor: null });
    expect(items()).toEqual(["No visitor message"]);
  });

  test("every preview sits inside a data-ph-mask element (PostHog replay masks it)", () => {
    render({ conversations: [summary(1), summary(2, { firstMessagePreview: "" })], nextCursor: null });
    const previews = [...container.querySelectorAll("ul.divide-y > li > a > span:first-child")];
    expect(previews).toHaveLength(2);
    for (const preview of previews) expect(preview.hasAttribute("data-ph-mask")).toBe(true);
    expect(container.querySelector("[data-ph-mask]")!.textContent).toBe("Question 1");
  });
});
