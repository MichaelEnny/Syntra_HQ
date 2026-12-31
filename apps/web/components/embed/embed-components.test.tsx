import { APP_NAME, DEFAULT_WIDGET_CONFIG, EMBED_MOBILE_BREAKPOINT_PX, MAX_MESSAGE_CHARS } from "@repo/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ChatPanel } from "./ChatPanel";
import { MessageList } from "./MessageList";
import { PANEL_FRAME_CLASSES } from "./panelLayout";

describe("MessageList", () => {
  test("renders messages as text, never HTML", () => {
    const html = renderToStaticMarkup(
      <MessageList
        typing={false}
        messages={[
          { id: "1", from: "visitor", text: "<b>hi</b>" },
          { id: "2", from: "bot", text: '<img src=x onerror="alert(1)">' },
        ]}
      />,
    );
    expect(html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(html).not.toContain("<b>");
    expect(html).not.toContain("<img");
  });

  test("shows a typing state", () => {
    expect(renderToStaticMarkup(<MessageList messages={[]} typing />)).toContain("Typing…");
  });
});

describe("ChatPanel", () => {
  const config = { ...DEFAULT_WIDGET_CONFIG, headerText: "Help <i>desk</i>", showBadge: true };

  test("shows the header text as text, a close button, an input and the badge", () => {
    const html = renderToStaticMarkup(<ChatPanel config={config} publicKey="pk_test" />);
    expect(html).toContain("Help &lt;i&gt;desk&lt;/i&gt;");
    expect(html).toContain('aria-label="Close chat"');
    expect(html).toMatch(new RegExp(`<textarea[^>]*maxLength="${MAX_MESSAGE_CHARS}"`));
    expect(html).toContain(`Powered by ${APP_NAME}`);
    expect(html).toContain("Ask a question");
  });

  test("hides the badge when showBadge is false", () => {
    const html = renderToStaticMarkup(<ChatPanel config={{ ...config, showBadge: false }} publicKey="pk_test" />);
    expect(html).not.toContain("Powered by");
  });
});

test("the panel's frame breakpoint matches the shared mobile breakpoint", () => {
  const breakpoints = [...PANEL_FRAME_CLASSES.matchAll(/min-\[(\d+)px\]:/g)].map((m) => Number(m[1]));
  expect(breakpoints.length).toBeGreaterThan(0);
  expect(breakpoints.every((b) => b === EMBED_MOBILE_BREAKPOINT_PX)).toBe(true);
});
