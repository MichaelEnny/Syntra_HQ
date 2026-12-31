import { EMBED_MESSAGE_SOURCE } from "@repo/shared";

export const VISITOR_ID_KEY = `${EMBED_MESSAGE_SOURCE}:visitor-id`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

let memoryId: string | null = null;

/** The iframe's localStorage, or null when the browser blocks it (e.g. third-party storage off). */
export function browserStorage(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * A random visitor ID, kept in the iframe's localStorage and reused across visits.
 * When storage is blocked or throws, falls back to an ID kept in memory for this page.
 */
export function getVisitorId(
  storage: KeyValueStore | null,
  newId: () => string = () => crypto.randomUUID(),
): string {
  try {
    const stored = storage?.getItem(VISITOR_ID_KEY);
    if (stored && UUID.test(stored)) return stored;
    const id = newId();
    storage?.setItem(VISITOR_ID_KEY, id);
    if (storage) return id;
  } catch {
    // Storage blocked: use the in-memory ID below.
  }
  memoryId ??= newId();
  return memoryId;
}

/** For tests only. */
export function resetMemoryVisitorId() {
  memoryId = null;
}
