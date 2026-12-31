// @vitest-environment jsdom
import { DEFAULT_WIDGET_CONFIG } from "@repo/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CHAT_ERROR_MESSAGES, resetMemoryConversations } from "../../lib/embed/chat";
import { ChatPanel } from "./ChatPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CONV = "33333333-3333-4333-8333-333333333333";
let container: HTMLDivElement;
let root: Root;
let bodies: Record<string, unknown>[];
let responses: (() => Response)[];

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetMemoryConversations();
  bodies = [];
  responses = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      const next = responses.shift();
      if (!next) throw new TypeError("Failed to fetch");
      return next();
    }),
  );
  Element.prototype.scrollIntoView = () => {};
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<ChatPanel config={DEFAULT_WIDGET_CONFIG} publicKey="pk_test_bakery" />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const textarea = () => container.querySelector("textarea")!;
async function type(text: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    setValue.call(textarea(), text);
    textarea().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function send(text: string) {
  await type(text);
  await act(async () => {
    container.querySelector("form")!.requestSubmit();
  });
  // Let the fetch promise and its state updates settle.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}
const bubbles = () => [...container.querySelectorAll("ol li")].map((li) => li.textContent);
const alert = () => container.querySelector('[role="alert"]')?.textContent ?? null;

describe("ChatPanel on the real chat route", () => {
  test("sends the key, visitor ID and message; shows the reply as text, not HTML", async () => {
    responses.push(() => Response.json({ conversationId: CONV, reply: '<img src=x onerror="alert(1)"> Open at 8.' }));
    await send("When do you open?");
    expect(bodies[0]).toMatchObject({ key: "pk_test_bakery", message: "When do you open?" });
    expect(bodies[0]!.visitorId).toMatch(/^[0-9a-f-]{36}$/);
    expect(bubbles()).toEqual(["You: When do you open?", 'Reply: <img src=x onerror="alert(1)"> Open at 8.']);
    expect(container.querySelector("ol img")).toBeNull();
  });

  test("the second message sends the same conversationId", async () => {
    responses.push(() => Response.json({ conversationId: CONV, reply: "One." }), () => Response.json({ conversationId: CONV, reply: "Two." }));
    await send("first");
    await send("second");
    expect(bodies.map((b) => b.conversationId)).toEqual([undefined, CONV]);
    expect(bodies[0]!.visitorId).toBe(bodies[1]!.visitorId);
  });

  test.each([
    ["rate_limited", 429],
    ["quota_reached", 429],
    ["message_blocked", 400],
  ] as const)("%s: the friendly message, the text back in the input, and the input still works", async (code, status) => {
    responses.push(() => Response.json({ error: { code, message: "x" } }, { status }));
    await send("Hello there");
    expect(alert()).toBe(CHAT_ERROR_MESSAGES[code]);
    expect(bubbles()).toEqual([]);
    expect(textarea().value).toBe("Hello there");
    expect(textarea().disabled).toBe(false);
    expect((container.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(false);

    // And the next try goes through, clearing the message.
    responses.push(() => Response.json({ conversationId: CONV, reply: "Hi!" }));
    await send("Hello there");
    expect(alert()).toBeNull();
    expect(bubbles()).toEqual(["You: Hello there", "Reply: Hi!"]);
  });

  test("a network error: the generic friendly message, input usable", async () => {
    await send("Anyone there?");
    expect(alert()).toBe(CHAT_ERROR_MESSAGES.other);
    expect(textarea().value).toBe("Anyone there?");
    expect(textarea().disabled).toBe(false);
  });
});
