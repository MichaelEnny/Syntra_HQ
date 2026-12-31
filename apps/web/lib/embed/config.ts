import "server-only";
import { publicKeySchema, type WidgetConfig } from "@repo/shared";
import { createServiceClient } from "../supabase/service";
import { findWidgetConfig, type WidgetConfigLookup } from "../widget/config";

/** Thrown when the lookup fails. Its message never carries the cause; that goes to the server log. */
export class EmbedConfigError extends Error {
  constructor() {
    super("The chat config could not be loaded.");
    this.name = "EmbedConfigError";
  }
}

/**
 * The plan-applied config the panel uses for a public key (`docs/project.md` §6.5).
 *
 * - A malformed key, or a key with no project: null, and the page shows its quiet message.
 * - A lookup failure (database, network, missing variable): logged here, then
 *   `EmbedConfigError`, which `app/embed/error.tsx` shows as the error state.
 *
 * It calls the same lookup as `GET /api/widget/config`, directly rather than over HTTP.
 */
export async function getEmbedConfig(key: string | undefined): Promise<WidgetConfig | null> {
  const parsed = publicKeySchema.safeParse(key);
  if (!parsed.success) return null;

  let result: WidgetConfigLookup;
  try {
    result = await findWidgetConfig(createServiceClient(), parsed.data);
  } catch (cause) {
    result = { status: "error", message: cause instanceof Error ? cause.message : String(cause) };
  }

  if (result.status === "ok") return result.config;
  if (result.status === "not_found") return null;
  console.error("embed config lookup failed:", result.message);
  throw new EmbedConfigError();
}
