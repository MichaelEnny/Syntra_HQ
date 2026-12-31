import { EMBED_MESSAGE_SOURCE, EMBED_PROTOCOL_VERSION } from "@repo/shared";
import { describe, expect, test, vi } from "vitest";
import { createHostLink } from "./hostLink";

const init = { source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION, type: "init" };
const HOST = "https://customer.example";

function setup() {
  const parent = { postMessage: vi.fn() };
  const link = createHostLink(parent);
  return { parent, link };
}

describe("receiving", () => {
  test("accepts init from the parent and remembers its origin", () => {
    const { parent, link } = setup();
    expect(link.receive({ data: init, origin: HOST, source: parent })).toBe(true);
    expect(link.hostOrigin).toBe(HOST);
  });

  test("ignores init from a window that isn't the parent", () => {
    const { link } = setup();
    expect(link.receive({ data: init, origin: HOST, source: { postMessage: vi.fn() } })).toBe(false);
    expect(link.receive({ data: init, origin: HOST, source: null })).toBe(false);
    expect(link.hostOrigin).toBeNull();
  });

  test.each([
    ["another app's message", { type: "init" }],
    ["wrong namespace", { ...init, source: "other-widget" }],
    ["a panel message", { ...init, type: "close" }],
    ["a string", "init"],
    ["null", null],
  ])("ignores %s from the parent", (_name, data) => {
    const { parent, link } = setup();
    expect(link.receive({ data, origin: HOST, source: parent })).toBe(false);
    expect(link.hostOrigin).toBeNull();
  });

  test("ignores an opaque origin", () => {
    const { parent, link } = setup();
    expect(link.receive({ data: init, origin: "null", source: parent })).toBe(false);
  });

  test("keeps the first origin: a later init from another origin is ignored", () => {
    const { parent, link } = setup();
    link.receive({ data: init, origin: HOST, source: parent });
    expect(link.receive({ data: init, origin: "https://evil.example", source: parent })).toBe(false);
    expect(link.hostOrigin).toBe(HOST);
  });

  test("with no parent (not framed) nothing is accepted", () => {
    const link = createHostLink(null);
    expect(link.receive({ data: init, origin: HOST, source: null })).toBe(false);
  });
});

describe("sending", () => {
  test("sends nothing before init", () => {
    const { parent, link } = setup();
    expect(link.send({ type: "close" })).toBe(false);
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  test("after init, sends contract messages only to the host origin, never *", () => {
    const { parent, link } = setup();
    link.receive({ data: init, origin: HOST, source: parent });
    link.send({ type: "close" });
    link.send({ type: "resize", height: 480 });
    link.send({ type: "unread", count: 2 });
    expect(parent.postMessage.mock.calls).toEqual([
      [{ source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION, type: "close" }, HOST],
      [{ source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION, type: "resize", height: 480 }, HOST],
      [{ source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION, type: "unread", count: 2 }, HOST],
    ]);
    expect(parent.postMessage.mock.calls.every(([, origin]) => origin !== "*")).toBe(true);
  });
});
