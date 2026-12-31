import { describe, expect, test, vi } from "vitest";
import { APP_NAME, EMBED_MOBILE_BREAKPOINT_PX } from "./constants";
import {
  EMBED_MESSAGE_SOURCE,
  EMBED_PROTOCOL_VERSION,
  embedMessage,
  parseEmbedMessage,
  parseLoaderMessage,
  parsePanelMessage,
} from "./embed";

const envelope = { source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION };

describe("namespace", () => {
  test("is derived from the app name, not typed in", () => {
    expect(EMBED_MESSAGE_SOURCE).toBe(`${APP_NAME.toLowerCase()}-widget`);
  });
});

describe("valid messages", () => {
  test.each([
    ["close", { ...envelope, type: "close" }],
    ["resize", { ...envelope, type: "resize", height: 520 }],
    ["resize with a fractional height", { ...envelope, type: "resize", height: 412.5 }],
    ["unread", { ...envelope, type: "unread", count: 3 }],
    ["unread with zero", { ...envelope, type: "unread", count: 0 }],
  ])("the loader accepts %s from the panel", (_name, message) => {
    expect(parsePanelMessage(message)).toEqual(message);
    expect(parseEmbedMessage(message)).toEqual(message);
  });

  test("the panel accepts init from the loader", () => {
    const message = { ...envelope, type: "init" };
    expect(parseLoaderMessage(message)).toEqual(message);
    expect(parseEmbedMessage(message)).toEqual(message);
  });

  test("extra fields are dropped", () => {
    expect(parsePanelMessage({ ...envelope, type: "close", extra: "<script>" })).toEqual({
      ...envelope,
      type: "close",
    });
  });
});

describe("direction", () => {
  test("the loader rejects init (it only receives panel messages)", () => {
    expect(parsePanelMessage({ ...envelope, type: "init" })).toBeNull();
  });

  test.each(["close", "resize", "unread"])("the panel rejects %s (it only receives init)", (type) => {
    expect(parseLoaderMessage({ ...envelope, type, height: 100, count: 1 })).toBeNull();
  });
});

describe("rejected messages return null", () => {
  test.each([
    ["wrong namespace", { ...envelope, source: "other-widget", type: "close" }],
    ["missing namespace", { version: EMBED_PROTOCOL_VERSION, type: "close" }],
    ["wrong version", { ...envelope, version: 2, type: "close" }],
    ["version as a string", { ...envelope, version: "1", type: "close" }],
    ["missing version", { source: EMBED_MESSAGE_SOURCE, type: "close" }],
    ["unknown type", { ...envelope, type: "explode" }],
    ["missing type", { ...envelope }],
    ["negative height", { ...envelope, type: "resize", height: -10 }],
    ["zero height", { ...envelope, type: "resize", height: 0 }],
    ["string height", { ...envelope, type: "resize", height: "500" }],
    ["NaN height", { ...envelope, type: "resize", height: Number.NaN }],
    ["infinite height", { ...envelope, type: "resize", height: Number.POSITIVE_INFINITY }],
    ["missing height", { ...envelope, type: "resize" }],
    ["negative unread count", { ...envelope, type: "unread", count: -1 }],
    ["fractional unread count", { ...envelope, type: "unread", count: 1.5 }],
    ["missing unread count", { ...envelope, type: "unread" }],
  ])("%s", (_name, message) => {
    expect(parsePanelMessage(message)).toBeNull();
    expect(parseEmbedMessage(message)).toBeNull();
  });

  test.each([
    ["null", null],
    ["undefined", undefined],
    ["a string", "close"],
    ["a JSON string", JSON.stringify({ ...envelope, type: "close" })],
    ["a number", 42],
    ["an array", [envelope]],
  ])("%s", (_name, data) => {
    expect(() => parseEmbedMessage(data)).not.toThrow();
    expect(parseEmbedMessage(data)).toBeNull();
    expect(parsePanelMessage(data)).toBeNull();
    expect(parseLoaderMessage(data)).toBeNull();
  });
});

describe("embedMessage", () => {
  test("fills in the namespace and version, and the result parses", () => {
    const resize = embedMessage({ type: "resize", height: 480 });
    expect(resize).toEqual({ ...envelope, type: "resize", height: 480 });
    expect(parsePanelMessage(resize)).toEqual(resize);
    expect(parseLoaderMessage(embedMessage({ type: "init" }))).toEqual({ ...envelope, type: "init" });
  });
});

test("the mobile breakpoint is 480 px", () => {
  expect(EMBED_MOBILE_BREAKPOINT_PX).toBe(480);
});

// widget.js bundles embed.ts and must stay small: zod alone adds ~92 KB gzipped.
test("embed.ts never loads zod, directly or through its imports", async () => {
  vi.resetModules();
  vi.doMock("zod", () => {
    throw new Error("embed.ts must not import zod");
  });
  try {
    await expect(import("./embed")).resolves.toHaveProperty("parsePanelMessage");
  } finally {
    vi.doUnmock("zod");
    vi.resetModules();
  }
});

