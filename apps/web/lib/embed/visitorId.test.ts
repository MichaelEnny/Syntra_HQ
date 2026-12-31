import { beforeEach, describe, expect, test } from "vitest";
import { VISITOR_ID_KEY, getVisitorId, resetMemoryVisitorId } from "./visitorId";

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const blocked = {
  getItem(): string | null {
    throw new DOMException("blocked", "SecurityError");
  },
  setItem() {
    throw new DOMException("blocked", "SecurityError");
  },
};

const UUID = /^[0-9a-f-]{36}$/;

beforeEach(() => resetMemoryVisitorId());

describe("getVisitorId", () => {
  test("creates a UUID and stores it", () => {
    const storage = new MemoryStorage();
    const id = getVisitorId(storage);
    expect(id).toMatch(UUID);
    expect(storage.getItem(VISITOR_ID_KEY)).toBe(id);
  });

  test("reuses the stored ID on the next visit", () => {
    const storage = new MemoryStorage();
    const first = getVisitorId(storage);
    expect(getVisitorId(storage)).toBe(first);
  });

  test("replaces a stored value that isn't a UUID", () => {
    const storage = new MemoryStorage();
    storage.setItem(VISITOR_ID_KEY, "<script>");
    const id = getVisitorId(storage);
    expect(id).toMatch(UUID);
    expect(storage.getItem(VISITOR_ID_KEY)).toBe(id);
  });

  test("falls back to one in-memory ID when storage throws", () => {
    const id = getVisitorId(blocked);
    expect(id).toMatch(UUID);
    expect(getVisitorId(blocked)).toBe(id);
  });

  test("falls back to one in-memory ID when there is no storage", () => {
    const id = getVisitorId(null);
    expect(getVisitorId(null)).toBe(id);
  });
});
