import type { Message } from "@repo/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Thread } from "./Thread";

const message = (role: Message["role"], body: string, n: number): Message => ({
  id: `m${n}`,
  conversationId: "c1",
  role,
  body,
  createdAt: `2026-12-31T22:0${n}:00+00:00`,
});

describe("Thread", () => {
  test("visitor and bot are marked differently, in the given order", () => {
    const html = renderToStaticMarkup(<Thread messages={[message("visitor", "Hours?", 1), message("bot", "8am.", 2)]} />);
    expect([...html.matchAll(/data-role="(\w+)"/g)].map((m) => m[1])).toEqual(["visitor", "bot"]);
    expect(html.indexOf("Visitor")).toBeLessThan(html.indexOf("Bot"));
    expect(html.indexOf("Hours?")).toBeLessThan(html.indexOf("8am."));
  });

  test("bodies render as text: <b>hi</b> shows the literal tags", () => {
    const html = renderToStaticMarkup(
      <Thread messages={[message("visitor", "<b>hi</b>", 1), message("bot", '<img src=x onerror="alert(1)">', 2)]} />,
    );
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<img");
  });

  test("no messages", () => {
    expect(renderToStaticMarkup(<Thread messages={[]} />)).toContain("This conversation has no messages.");
  });

  test("every message body, visitor and bot, is inside a data-ph-mask element (PostHog replay masks it)", () => {
    const html = renderToStaticMarkup(<Thread messages={[message("visitor", "Secret question", 1), message("bot", "Secret answer", 2)]} />);
    const masked = [...html.matchAll(/<p data-ph-mask=""[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]);
    expect(masked).toEqual(["Secret question", "Secret answer"]);
  });
});
