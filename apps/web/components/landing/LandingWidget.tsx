import { publicKeySchema } from "@repo/shared";

/**
 * Where the landing page loads the widget from. The landing page is served by the app
 * itself, so the widget's origin is the page's own origin: a same-origin path is what
 * `appOrigin()` would return from the request, without reading request headers (which
 * would make `/` dynamic) and whatever NEXT_PUBLIC_APP_URL says.
 */
export const LANDING_WIDGET_SRC = "/widget.js";

/**
 * The landing widget's public key from LANDING_WIDGET_KEY: trimmed, or null when it's
 * unset, empty or not a public key. Null means no widget, and no error.
 */
export function landingWidgetKey(value: string | undefined): string | null {
  const key = value?.trim();
  if (!key) return null;
  return publicKeySchema.safeParse(key).success ? key : null;
}

/**
 * The app's own widget on the landing page: the same tag customers paste (`/widget.js`
 * with `data-key`), loaded `async` so it never holds up the page. The button is fixed
 * in a corner, so it causes no layout shift.
 */
export function LandingWidget({ widgetKey }: { widgetKey: string | null }) {
  if (!widgetKey) return null;
  return <script async src={LANDING_WIDGET_SRC} data-key={widgetKey} />;
}
