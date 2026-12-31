import { embedMessage, parseLoaderMessage, type PanelMessage } from "@repo/shared";

/** A panel message without the envelope, which `embedMessage` adds. */
export type PanelPayload = PanelMessage extends infer M
  ? M extends PanelMessage
    ? Omit<M, "source" | "version">
    : never
  : never;

interface Target {
  postMessage(message: unknown, targetOrigin: string): void;
}

interface IncomingEvent {
  data: unknown;
  origin: string;
  source: unknown;
}

/**
 * The panel's side of the postMessage contract (§6.5, §9).
 *
 * - Only messages from the parent window that parse as `init` are accepted.
 * - The first valid `init` fixes the host origin. Later messages from another origin are ignored.
 * - Messages go only to that origin, never "*". Nothing is sent before `init`.
 */
export function createHostLink(parent: Target | null) {
  let hostOrigin: string | null = null;

  return {
    get hostOrigin() {
      return hostOrigin;
    },

    /** Returns true when the event was a valid `init` from the parent. */
    receive(event: IncomingEvent): boolean {
      if (!parent || event.source !== parent) return false;
      // An opaque origin ("null", e.g. a file:// page) can't be targeted safely.
      if (!event.origin || event.origin === "null") return false;
      if (hostOrigin !== null && event.origin !== hostOrigin) return false;
      const message = parseLoaderMessage(event.data);
      if (message?.type !== "init") return false;
      hostOrigin = event.origin;
      return true;
    },

    /** Posts to the host. Returns false (and sends nothing) before `init`. */
    send(payload: PanelPayload): boolean {
      if (!parent || hostOrigin === null) return false;
      parent.postMessage(embedMessage(payload), hostOrigin);
      return true;
    },
  };
}

export type HostLink = ReturnType<typeof createHostLink>;
