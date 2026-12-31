import { z } from "zod";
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
 */
export const EMBED_MESSAGE_SOURCE = `${APP_NAME.toLowerCase()}-widget`;
export const EMBED_PROTOCOL_VERSION = 1;

const envelope = {
  source: z.literal(EMBED_MESSAGE_SOURCE),
  version: z.literal(EMBED_PROTOCOL_VERSION),
};

// panel → loader
const closeSchema = z.object({ ...envelope, type: z.literal("close") });
const resizeSchema = z.object({
  ...envelope,
  type: z.literal("resize"),
  /** The panel's content height in CSS px. */
  height: z.number().positive(),
});
const unreadSchema = z.object({
  ...envelope,
  type: z.literal("unread"),
  count: z.number().int().nonnegative(),
});

// loader → panel
const initSchema = z.object({ ...envelope, type: z.literal("init") });

export const panelMessageSchema = z.discriminatedUnion("type", [closeSchema, resizeSchema, unreadSchema]);
export const loaderMessageSchema = z.discriminatedUnion("type", [initSchema]);
export const embedMessageSchema = z.discriminatedUnion("type", [
  closeSchema,
  resizeSchema,
  unreadSchema,
  initSchema,
]);

/** Sent by the panel, received by the loader. */
export type PanelMessage = z.infer<typeof panelMessageSchema>;
/** Sent by the loader, received by the panel. */
export type LoaderMessage = z.infer<typeof loaderMessageSchema>;
export type EmbedMessage = z.infer<typeof embedMessageSchema>;

type Envelope = "source" | "version";
type Payload<M> = M extends unknown ? Omit<M, Envelope> : never;

/** Builds a message with the namespace and version filled in. */
export function embedMessage(payload: Payload<EmbedMessage>): EmbedMessage {
  return { source: EMBED_MESSAGE_SOURCE, version: EMBED_PROTOCOL_VERSION, ...payload };
}

const parseWith =
  <T>(schema: z.ZodType<T>) =>
  (data: unknown): T | null => {
    const result = schema.safeParse(data);
    return result.success ? result.data : null;
  };

/** For the loader: a message from the panel, or null. */
export const parsePanelMessage = parseWith(panelMessageSchema);
/** For the panel: a message from the loader, or null. */
export const parseLoaderMessage = parseWith(loaderMessageSchema);
/** Any widget message, or null. */
export const parseEmbedMessage = parseWith(embedMessageSchema);
