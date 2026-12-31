/** Any site may call the widget routes: the loader runs on customers' pages. No credentials. */
export const WIDGET_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
} as const;

/** Browsers may reuse a config for 60 seconds, so an owner's change shows within a minute. */
export const WIDGET_CONFIG_CACHE_CONTROL = "public, max-age=60";
