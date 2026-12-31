// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readConfig } from "./config";
import { boot, readScript, type Widget } from "./loader";
import { EMBED_MESSAGE_SOURCE, type WidgetConfig } from "./shared";

const ORIGIN = "https://app.test";
const KEY = `pk_${"a".repeat(43)}`;
const config: WidgetConfig = {
  buttonColor: "#ff0066",
  position: "top-left",
  label: "Ask us",
  animation: "slide",
  headerText: "Help",
  showBadge: true,
};
const envelope = { source: EMBED_MESSAGE_SOURCE, version: 1 };

function script(src = `${ORIGIN}/widget.js`, key = KEY): HTMLScriptElement {
  const s = document.createElement("script");
  s.src = src;
  s.dataset.key = key;
  return s;
}

const json = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

/** A fresh window state per test: the guard lives on `window`. */
beforeEach(() => {
  delete (window as unknown as Record<symbol, unknown>)[Symbol.for(`${EMBED_MESSAGE_SOURCE}:loaded`)];
  document.body.innerHTML = "";
});
afterEach(() => vi.useRealTimers());

async function bootWith(fetchFn: typeof fetch, s = script()): Promise<Widget | null> {
  return boot(document, s, fetchFn);
}

describe("reading the script tag", () => {
  test("gets the key and the app origin from the script's own src", () => {
    expect(readScript(script("https://app.test/widget.js?v=1"))).toEqual({ key: KEY, origin: ORIGIN });
  });

  test.each([
    ["no script", null],
    ["no key", script(`${ORIGIN}/widget.js`, "")],
    ["a key without the pk_ prefix", script(`${ORIGIN}/widget.js`, "sk_secret")],
  ])("%s gives null", (_name, s) => {
    expect(readScript(s)).toBeNull();
  });
});

describe("config", () => {
  test("fetches the config for the key from the app origin", async () => {
    const fetchFn = json({ config });
    await bootWith(fetchFn);
    expect(fetchFn).toHaveBeenCalledWith(`${ORIGIN}/api/widget/config?key=${KEY}`, { credentials: "omit" });
  });

  test("a valid config renders one button in a shadow root, styled from the config", async () => {
    const widget = await bootWith(json({ config }));
    expect(widget).not.toBeNull();
    expect(document.body.children).toHaveLength(1);
    expect(document.body.firstElementChild).toBe(widget!.host);
    // Closed shadow root: the host page can't reach in.
    expect(widget!.host.shadowRoot).toBeNull();
    const buttons = widget!.root.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toContain("Ask us");
    const css = widget!.root.querySelector("style")!.textContent!;
    expect(css).toContain("background: #ff0066");
    expect(css).toMatch(/\.button \{[^}]*top: 20px; left: 20px/);
  });

  test.each([
    ["a 404", json({ error: { code: "not_found", message: "x" } }, 404)],
    ["a 500", json({}, 500)],
    ["bad JSON", vi.fn(async () => new Response("<html>", { status: 200 }))],
    ["the wrong shape", json({ config: { ...config, buttonColor: "red" } })],
    ["a network error", vi.fn(async () => Promise.reject(new TypeError("offline")))],
  ])("%s adds nothing to the page and logs nothing", async (_name, fetchFn) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await bootWith(fetchFn as unknown as typeof fetch)).toBeNull();
    expect(document.body.children).toHaveLength(0);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  test("a bad key in the tag renders nothing and fetches nothing", async () => {
    const fetchFn = json({ config });
    expect(await bootWith(fetchFn, script(`${ORIGIN}/widget.js`, "nope"))).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(document.body.children).toHaveLength(0);
  });

  test("the script loaded twice renders one button", async () => {
    const fetchFn = json({ config });
    await Promise.all([bootWith(fetchFn), bootWith(fetchFn)]);
    await bootWith(fetchFn);
    expect(document.body.children).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  test("readConfig keeps only known fields", () => {
    expect(readConfig({ config: { ...config, extra: "<script>" } })).toEqual(config);
  });
});

describe("opening and messages", () => {
  async function openWidget() {
    const widget = (await bootWith(json({ config })))!;
    widget.button.click();
    const frame = widget.frame()!;
    return { widget, frame };
  }

  const from = (data: unknown, origin: string, source: unknown) =>
    new MessageEvent("message", { data, origin, source: source as MessageEventSource });

  test("click opens the panel at /embed with the key and the configured animation", async () => {
    const { widget, frame } = await openWidget();
    expect(frame.src).toBe(`${ORIGIN}/embed?key=${KEY}`);
    expect(frame.classList.contains("open")).toBe(true);
    expect(frame.classList.contains("slide")).toBe(true);
    expect(widget.button.getAttribute("aria-expanded")).toBe("true");
  });

  test("sends init to the iframe with the app origin as target, never *", async () => {
    vi.useFakeTimers();
    const { frame } = await openWidget();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    frame.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(600);
    expect(post).toHaveBeenCalled();
    for (const [message, target] of post.mock.calls) {
      expect(message).toEqual({ ...envelope, type: "init" });
      expect(target).toBe(ORIGIN);
    }
  });

  test("stops resending init once the panel answers", async () => {
    vi.useFakeTimers();
    const { widget, frame } = await openWidget();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    frame.dispatchEvent(new Event("load"));
    widget.onMessage(from({ ...envelope, type: "resize", height: 500 }, ORIGIN, frame.contentWindow));
    const calls = post.mock.calls.length;
    vi.advanceTimersByTime(2000);
    expect(post.mock.calls.length).toBe(calls);
  });

  test("close hides the iframe", async () => {
    const { widget, frame } = await openWidget();
    widget.onMessage(from({ ...envelope, type: "close" }, ORIGIN, frame.contentWindow));
    expect(frame.classList.contains("open")).toBe(false);
    expect(widget.button.getAttribute("aria-expanded")).toBe("false");
  });

  test("resize sets the iframe's height", async () => {
    const { widget, frame } = await openWidget();
    widget.onMessage(from({ ...envelope, type: "resize", height: 432.4 }, ORIGIN, frame.contentWindow));
    expect(frame.style.height).toBe("432px");
  });

  test("unread shows the count on the button, and 0 hides it", async () => {
    const { widget, frame } = await openWidget();
    const badge = widget.root.querySelector<HTMLElement>(".badge")!;
    expect(badge.hidden).toBe(true);
    widget.onMessage(from({ ...envelope, type: "unread", count: 3 }, ORIGIN, frame.contentWindow));
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe("3");
    widget.onMessage(from({ ...envelope, type: "unread", count: 0 }, ORIGIN, frame.contentWindow));
    expect(badge.hidden).toBe(true);
  });

  test("ignores messages from another origin", async () => {
    const { widget, frame } = await openWidget();
    widget.onMessage(from({ ...envelope, type: "close" }, "https://evil.test", frame.contentWindow));
    expect(frame.classList.contains("open")).toBe(true);
  });

  test("ignores messages from the right origin but not from the iframe", async () => {
    const { widget, frame } = await openWidget();
    widget.onMessage(from({ ...envelope, type: "close" }, ORIGIN, window));
    widget.onMessage(from({ ...envelope, type: "close" }, ORIGIN, null));
    expect(frame.classList.contains("open")).toBe(true);
  });

  test("ignores messages that don't parse", async () => {
    const { widget, frame } = await openWidget();
    widget.onMessage(from({ type: "close" }, ORIGIN, frame.contentWindow));
    widget.onMessage(from({ ...envelope, type: "resize", height: -5 }, ORIGIN, frame.contentWindow));
    expect(frame.classList.contains("open")).toBe(true);
    expect(frame.style.height).toBe("");
  });

  test("the real window listener applies the same rules", async () => {
    const { frame } = await openWidget();
    window.dispatchEvent(from({ ...envelope, type: "close" }, "https://evil.test", frame.contentWindow));
    expect(frame.classList.contains("open")).toBe(true);
    window.dispatchEvent(from({ ...envelope, type: "close" }, ORIGIN, frame.contentWindow));
    expect(frame.classList.contains("open")).toBe(false);
  });
});
