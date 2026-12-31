import {
  DEFAULT_WIDGET_CONFIG,
  applyPlanToConfig,
  publicKeySchema,
  type WidgetConfig,
} from "@repo/shared";

/**
 * The config the panel uses for a public key, or null for a bad key.
 *
 * For now every valid-looking key gets the Free defaults. P2P-T08 swaps this for the
 * real lookup through the widget config route (P2P-T05). Keep callers on this one function.
 */
export async function getEmbedConfig(key: string | undefined): Promise<WidgetConfig | null> {
  if (!publicKeySchema.safeParse(key).success) return null;
  return applyPlanToConfig("free", DEFAULT_WIDGET_CONFIG);
}
