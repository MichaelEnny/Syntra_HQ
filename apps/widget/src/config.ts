import { MAX_WIDGET_LABEL_CHARS, WIDGET_ANIMATIONS, WIDGET_POSITIONS, type WidgetConfig } from "./shared";

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const oneOf = <T extends string>(values: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (values as readonly string[]).includes(v);

/** The `config` from a `GET /api/widget/config` response, or null if it has the wrong shape. */
export function readConfig(body: unknown): WidgetConfig | null {
  if (typeof body !== "object" || body === null) return null;
  const c = (body as { config?: unknown }).config;
  if (typeof c !== "object" || c === null) return null;
  const v = c as Record<string, unknown>;
  if (
    typeof v.buttonColor !== "string" ||
    !HEX_COLOR.test(v.buttonColor) ||
    !oneOf(WIDGET_POSITIONS, v.position) ||
    typeof v.label !== "string" ||
    v.label.length > MAX_WIDGET_LABEL_CHARS ||
    !oneOf(WIDGET_ANIMATIONS, v.animation) ||
    typeof v.headerText !== "string" ||
    typeof v.showBadge !== "boolean"
  ) {
    return null;
  }
  return {
    buttonColor: v.buttonColor,
    position: v.position,
    label: v.label,
    animation: v.animation,
    headerText: v.headerText,
    showBadge: v.showBadge,
  };
}

/** Fetches the config. Any failure (network, non-200, bad JSON, bad shape) gives null, quietly. */
export async function fetchConfig(
  origin: string,
  key: string,
  fetchFn: typeof fetch,
): Promise<WidgetConfig | null> {
  try {
    const res = await fetchFn(`${origin}/api/widget/config?key=${encodeURIComponent(key)}`, {
      credentials: "omit",
    });
    if (!res.ok) return null;
    return readConfig(await res.json());
  } catch {
    return null;
  }
}
