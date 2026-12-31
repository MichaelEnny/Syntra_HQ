import type { Database } from "@repo/db";
import {
  DEFAULT_WIDGET_CONFIG,
  PLANS,
  WIDGET_ANIMATIONS,
  WIDGET_POSITIONS,
  applyPlanToConfig,
  type Plan,
  type WidgetConfig,
} from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

type StoredConfigRow = Pick<
  Database["public"]["Tables"]["widget_configs"]["Row"],
  "button_color" | "position" | "label" | "animation" | "header_text" | "show_badge"
>;

const isIn = <T extends string>(values: readonly T[], value: string): value is T =>
  (values as readonly string[]).includes(value);

/**
 * A stored row as a `WidgetConfig`. The table's check constraints already limit
 * these values; a value outside them falls back to the default, never through.
 */
export function toWidgetConfig(row: StoredConfigRow): WidgetConfig {
  return {
    buttonColor: row.button_color,
    position: isIn(WIDGET_POSITIONS, row.position) ? row.position : DEFAULT_WIDGET_CONFIG.position,
    label: row.label,
    animation: isIn(WIDGET_ANIMATIONS, row.animation)
      ? row.animation
      : DEFAULT_WIDGET_CONFIG.animation,
    headerText: row.header_text,
    showBadge: row.show_badge,
  };
}

/** An unknown plan value gets Free, the plan that allows least. */
export const toPlan = (value: string | null | undefined): Plan =>
  value && isIn(PLANS, value) ? value : "free";

export type WidgetConfigLookup =
  | { status: "ok"; config: WidgetConfig }
  | { status: "not_found" }
  | { status: "error"; message: string };

/**
 * The plan-applied config for a public key, read with the service client: the
 * caller is a visitor, who has no Supabase role. Reads only the config and the
 * owner's plan, so nothing else about the project can leak from here.
 */
export async function findWidgetConfig(
  client: SupabaseClient<Database>,
  publicKey: string,
): Promise<WidgetConfigLookup> {
  const { data, error } = await client
    .from("projects")
    .select(
      "accounts(plan), widget_configs(button_color, position, label, animation, header_text, show_badge)",
    )
    .eq("public_key", publicKey)
    .maybeSingle();

  if (error) return { status: "error", message: error.message };
  if (!data?.widget_configs) return { status: "not_found" };

  const plan = toPlan(data.accounts?.plan);
  return { status: "ok", config: applyPlanToConfig(plan, toWidgetConfig(data.widget_configs)) };
}
