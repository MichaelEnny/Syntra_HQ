import { APP_NAME } from "./constants";

/**
 * Messages between the widget loader (on the customer's page) and the /embed panel
 * (in the iframe), sent with `postMessage`. See docs/project.md §6.5 and §9.
 *
 * Every message carries `source` and `version`, so any other postMessage traffic on
 * the page is ignored. Parsing never throws: anything that doesn't match is `null`.
 *
 * Checking `event.origin` is still the receiver's job. The panel learns the host
 * page's origin from the `init` message's `event.origin` and replies only to it.
 *
 * Plain type guards, no zod: the loader bundles this file into widget.js, which must
 * stay small. Keep this file free of imports that pull in libraries.
 */
export const EMBED_MESSAGE_SOURCE = `${APP_NAME.toLowerCase()}-widget`;
export const EMBED_PROTOCOL_VERSION = 1 as const;

interface Envelope {
  source: string;
  version: typeof EMBED_PROTOCOL_VERSION;
}

// panel → loader
export interface CloseMessage extends Envelope {
  type: "close";
}
export interface ResizeMessage extends Envelope {
  type: "resize";
  /** The panel's content height in CSS px. Positive and finite. */
  height: number;
}
export interface UnreadMessage extends Envelope {
  type: "unread";
  /** A whole number, 0 or more. */
  count: number;
}

// loader → panel
export interface InitMessage extends Envelope {
  type: "init";
}

/** Sent by the panel, received by the loader. */
export type PanelMessage = CloseMessage | ResizeMessage | UnreadMessage;
/** Sent by the loader, received by the panel. */
export type LoaderMessage = InitMessage;
export type EmbedMessage = PanelMessage | LoaderMessage;

type Payload<M> = M extends unknown ? Omit<M, keyof Envelope> : never;

const envelope = (): Envelope => ({ source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION });

/** Builds a message with the namespace and version filled in. */
export function embedMessage(payload: Payload<EmbedMessage>): EmbedMessage {
  return { ...envelope(), ...payload };
}

type Fields = Record<string, unknown>;

/** A plain object carrying this widget's namespace and protocol version. */
function ownMessage(data: unknown): Fields | null {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const fields = data as Fields;
  return fields.source === EMBED_MESSAGE_SOURCE && fields.version === EMBED_PROTOCOL_VERSION
    ? fields
    : null;
}

const isPositiveFinite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

// Each reader copies only the known fields, so extra fields never reach the caller.
function readPanel(m: Fields): PanelMessage | null {
  switch (m.type) {
    case "close":
      return { ...envelope(), type: "close" };
    case "resize":
      return isPositiveFinite(m.height) ? { ...envelope(), type: "resize", height: m.height } : null;
    case "unread":
      return isCount(m.count) ? { ...envelope(), type: "unread", count: m.count } : null;
    default:
      return null;
  }
}

function readLoader(m: Fields): LoaderMessage | null {
  return m.type === "init" ? { ...envelope(), type: "init" } : null;
}

/** For the loader: a message from the panel, or null. */
export function parsePanelMessage(data: unknown): PanelMessage | null {
  const m = ownMessage(data);
  return m ? readPanel(m) : null;
}

/** For the panel: a message from the loader, or null. */
export function parseLoaderMessage(data: unknown): LoaderMessage | null {
  const m = ownMessage(data);
  return m ? readLoader(m) : null;
}

/** Any widget message, or null. */
export function parseEmbedMessage(data: unknown): EmbedMessage | null {
  const m = ownMessage(data);
  return m ? (readPanel(m) ?? readLoader(m)) : null;
}
