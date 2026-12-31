/** Reads one request header; `headers()` from next/headers fits. */
export interface HeaderSource {
  get(name: string): string | null;
}

const firstValue = (value: string | null) => value?.split(",")[0]?.trim() || null;
const isLocal = (host: string) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);

/**
 * The origin the widget is served from: NEXT_PUBLIC_APP_URL when set, else the
 * request's own origin, so the snippet is right on every Vercel preview.
 * No trailing slash. Null when neither is known.
 */
export function appOrigin(appUrl: string | undefined, headers: HeaderSource): string | null {
  const configured = appUrl?.trim().replace(/\/+$/, "");
  if (configured) return configured;

  const host = firstValue(headers.get("x-forwarded-host")) ?? firstValue(headers.get("host"));
  if (!host) return null;
  const proto = firstValue(headers.get("x-forwarded-proto")) ?? (isLocal(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** The tag an owner pastes into their site. */
export function installSnippet(origin: string, publicKey: string): string {
  return `<script src="${origin}/widget.js" data-key="${publicKey}"></script>`;
}

export const INSTALL_STEPS = [
  "Copy the tag.",
  "Paste it just before the closing </body> tag on every page of your site.",
  "Reload your site. The chat button appears in the corner.",
] as const;
