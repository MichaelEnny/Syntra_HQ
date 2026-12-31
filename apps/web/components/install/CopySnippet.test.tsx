// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { COPIED_MS, CopySnippet } from "./CopySnippet";

// Tells React this is a test environment, so `act` works without warnings.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SNIPPET = '<script src="https://preview.example/widget.js" data-key="pk_abc"></script>';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<CopySnippet snippet={SNIPPET} />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = () => container.querySelector("button")!;
const status = () => container.querySelector('[role="status"]')!.textContent;
const setClipboard = (clipboard: unknown) =>
  vi.stubGlobal("navigator", { ...navigator, clipboard });

describe("CopySnippet", () => {
  test("shows the tag as text, not as an element", () => {
    expect(container.querySelector('[data-testid="install-snippet"]')!.textContent).toBe(SNIPPET);
    expect(container.querySelector("script")).toBeNull();
  });

  test("Copy puts exactly the tag on the clipboard and shows Copied, then resets", async () => {
    const writeText = vi.fn(async () => {});
    setClipboard({ writeText });

    await act(async () => button().click());
    expect(writeText).toHaveBeenCalledWith(SNIPPET);
    expect(button().textContent).toBe("Copied");
    expect(status()).toContain("clipboard");

    act(() => vi.advanceTimersByTime(COPIED_MS));
    expect(button().textContent).toBe("Copy");
    expect(status()).toBe("");
  });

  test("a blocked clipboard shows the tag selected in a plain-text box", async () => {
    setClipboard({ writeText: vi.fn(async () => Promise.reject(new Error("NotAllowedError"))) });

    await act(async () => button().click());
    const box = container.querySelector("textarea")!;
    expect(box.value).toBe(SNIPPET);
    expect(box.readOnly).toBe(true);
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, SNIPPET.length]);
    expect(button().textContent).toBe("Copy");
    expect(status()).toContain("Ctrl+C");
  });

  test("no clipboard API at all gives the same fallback", async () => {
    setClipboard(undefined);
    await act(async () => button().click());
    expect(container.querySelector("textarea")!.value).toBe(SNIPPET);
  });
});
