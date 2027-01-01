import { describe, expect, test } from "vitest";
import type { Database } from "@repo/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toConfigUpdate, updateWidgetConfig } from "./update";

const PROJECT = "00000000-0000-4000-8000-000000000001";

const stored = {
  project_id: PROJECT,
  button_color: "#000000",
  position: "bottom-right",
  label: "Chat with us",
  animation: "slide",
  header_text: "Chat with us",
  show_badge: true,
};

/** Records the update call and answers like PostgREST's update → select → maybeSingle. */
function fakeService(row: typeof stored | null, error: { message: string } | null = null) {
  const calls: { table?: string; update?: Record<string, unknown>; eq?: [string, string]; select?: string } = {};
  const client = {
    from(table: string) {
      calls.table = table;
      return {
        update(values: Record<string, unknown>) {
          calls.update = values;
          return {
            eq(column: string, value: string) {
              calls.eq = [column, value];
              return {
                select(columns: string) {
                  calls.select = columns;
                  return {
                    maybeSingle: async () => ({
                      data: error || !row ? null : { ...row, ...values },
                      error,
                    }),
                  };
                },
              };
            },
          };
        },
      };
    },
  };
  return { client: client as unknown as SupabaseClient<Database>, calls };
}

describe("toConfigUpdate", () => {
  test("maps every field to its column", () => {
    expect(
      toConfigUpdate({
        buttonColor: "#123abc",
        position: "bottom-left",
        label: "Help",
        animation: "fade",
        headerText: "Ask us",
        showBadge: false,
      }),
    ).toEqual({
      button_color: "#123abc",
      position: "bottom-left",
      label: "Help",
      animation: "fade",
      header_text: "Ask us",
      show_badge: false,
    });
  });

  test("includes only the fields that were sent", () => {
    expect(toConfigUpdate({ buttonColor: "#ff0000" })).toEqual({ button_color: "#ff0000" });
  });

  test("keeps a false badge: false is a value, not a missing field", () => {
    expect(toConfigUpdate({ showBadge: false })).toEqual({ show_badge: false });
  });
});

describe("updateWidgetConfig", () => {
  test("updates only this project's row and the sent columns, and returns the stored config", async () => {
    const { client, calls } = fakeService(stored);
    const config = await updateWidgetConfig(client, PROJECT, { buttonColor: "#ff0000", label: "Help" });

    expect(calls.table).toBe("widget_configs");
    expect(calls.update).toEqual({ button_color: "#ff0000", label: "Help" });
    expect(calls.eq).toEqual(["project_id", PROJECT]);
    expect(config).toEqual({
      buttonColor: "#ff0000",
      position: "bottom-right",
      label: "Help",
      animation: "slide",
      headerText: "Chat with us",
      showBadge: true,
    });
  });

  test("returns null when the project has no config row", async () => {
    const { client } = fakeService(null);
    expect(await updateWidgetConfig(client, PROJECT, { label: "Help" })).toBeNull();
  });

  test("throws on a database error", async () => {
    const { client } = fakeService(stored, { message: "boom" });
    await expect(updateWidgetConfig(client, PROJECT, { label: "Help" })).rejects.toThrow(/boom/);
  });
});
