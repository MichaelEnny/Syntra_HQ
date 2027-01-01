import type { Database } from "@repo/db";
import type { UpdateConfigRequest, WidgetConfig } from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toWidgetConfig } from "./config";

type ConfigUpdate = Database["public"]["Tables"]["widget_configs"]["Update"];

const CONFIG_COLUMNS = "button_color, position, label, animation, header_text, show_badge";

/** The columns to change: only the fields that were sent. */
export function toConfigUpdate(input: UpdateConfigRequest): ConfigUpdate {
  const update: ConfigUpdate = {};
  if (input.buttonColor !== undefined) update.button_color = input.buttonColor;
  if (input.position !== undefined) update.position = input.position;
  if (input.label !== undefined) update.label = input.label;
  if (input.animation !== undefined) update.animation = input.animation;
  if (input.headerText !== undefined) update.header_text = input.headerText;
  if (input.showBadge !== undefined) update.show_badge = input.showBadge;
  return update;
}

/**
 * Saves the sent fields of a project's widget config and returns the stored config.
 * Null when the project has no config row.
 *
 * Pass the service client: owners can only read `widget_configs`. Call it only after
 * the route has checked ownership (`getOwnedProject`) and the plan on the server.
 */
export async function updateWidgetConfig(
  service: SupabaseClient<Database>,
  projectId: string,
  input: UpdateConfigRequest,
): Promise<WidgetConfig | null> {
  const { data, error } = await service
    .from("widget_configs")
    .update(toConfigUpdate(input))
    .eq("project_id", projectId)
    .select(CONFIG_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`Could not save the widget config: ${error.message}`);
  return data ? toWidgetConfig(data) : null;
}
