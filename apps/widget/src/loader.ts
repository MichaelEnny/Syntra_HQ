import { fetchConfig } from "./config";
import { EMBED_MESSAGE_SOURCE, PUBLIC_KEY_PREFIX, embedMessage, parsePanelMessage, type WidgetConfig } from "./shared";
import { widgetCss } from "./styles";

/** The one global: a guard so a script pasted twice runs once. */
const GUARD = Symbol.for(`${EMBED_MESSAGE_SOURCE}:loaded`);

const INIT_RETRY_MS = 250;
const INIT_MAX_TRIES = 40;

export interface Widget {
  host: HTMLElement;
  root: ShadowRoot;
  button: HTMLButtonElement;
  /** Created on first open. */
  frame(): HTMLIFrameElement | null;
  /** The panel's message handler, exposed for tests. */
  onMessage(event: MessageEvent): void;
}

/** Reads the public key and the app origin from the widget's own script tag. */
export function readScript(script: HTMLScriptElement | null): { key: string; origin: string } | null {
  const key = script?.dataset.key;
  if (!script || !key || !key.startsWith(PUBLIC_KEY_PREFIX)) return null;
  try {
    const origin = new URL(script.src).origin;
    return origin && origin !== "null" ? { key, origin } : null;
  } catch {
    return null;
  }
}

/** Builds the button and panel in a shadow root. */
export function mount(doc: Document, config: WidgetConfig, origin: string, key: string): Widget {
  const win = doc.defaultView as Window;
  const host = doc.createElement("div");
  const root = host.attachShadow({ mode: "closed" });

  const style = doc.createElement("style");
  style.textContent = widgetCss(config);

  const button = doc.createElement("button");
  button.type = "button";
  button.className = "button";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-haspopup", "dialog");
  const label = doc.createElement("span");
  label.textContent = config.label;
  const badge = doc.createElement("span");
  badge.className = "badge";
  badge.hidden = true;
  badge.setAttribute("aria-label", "unread messages");
  button.append(label, badge);

  root.append(style, button);
  doc.body.appendChild(host);

  let iframe: HTMLIFrameElement | null = null;
  let open = false;
  let heard = false;
  let initTimer: ReturnType<typeof setInterval> | undefined;

  const sendInit = () => iframe?.contentWindow?.postMessage(embedMessage({ type: "init" }), origin);

  const setOpen = (next: boolean) => {
    open = next;
    iframe?.classList.toggle("open", next);
    button.setAttribute("aria-expanded", String(next));
    if (next) iframe?.focus();
  };

  const setUnread = (count: number) => {
    badge.hidden = count === 0;
    badge.textContent = count > 99 ? "99+" : String(count);
  };

  const createFrame = () => {
    iframe = doc.createElement("iframe");
    iframe.className = `panel ${config.animation}`;
    iframe.title = config.headerText;
    iframe.src = `${origin}/embed?key=${encodeURIComponent(key)}`;
    iframe.setAttribute("allow", "clipboard-write");
    // The panel may hydrate after the frame's load event, so retry init until it answers.
    iframe.addEventListener("load", () => {
      sendInit();
      let tries = 0;
      clearInterval(initTimer);
      initTimer = setInterval(() => {
        if (heard || ++tries >= INIT_MAX_TRIES) return clearInterval(initTimer);
        sendInit();
      }, INIT_RETRY_MS);
    });
    root.append(iframe);
    // Force a style pass so the opening transition runs.
    void iframe.offsetWidth;
  };

  button.addEventListener("click", () => {
    if (!iframe) createFrame();
    setOpen(!open);
  });

  const onMessage = (event: MessageEvent) => {
    // Only the panel we opened, from the app's origin.
    if (!iframe || event.origin !== origin || event.source !== iframe.contentWindow) return;
    const message = parsePanelMessage(event.data);
    if (!message) return;
    heard = true;
    if (message.type === "close") {
      setOpen(false);
      button.focus();
    } else if (message.type === "resize") {
      iframe.style.height = `${Math.round(message.height)}px`;
    } else {
      setUnread(message.count);
    }
  };
  win.addEventListener("message", onMessage);

  return { host, root, button, frame: () => iframe, onMessage };
}

/**
 * Entry point. Runs once per page, renders nothing on any failure, and touches the
 * host page only through its own shadow root and one guard symbol.
 */
export async function boot(
  doc: Document,
  script: HTMLScriptElement | null,
  fetchFn: typeof fetch,
): Promise<Widget | null> {
  const win = doc.defaultView as (Window & { [GUARD]?: true }) | null;
  if (!win || win[GUARD]) return null;
  win[GUARD] = true;

  const source = readScript(script);
  if (!source) return null;
  const config = await fetchConfig(source.origin, source.key, fetchFn);
  if (!config) return null;

  if (!doc.body) await new Promise((r) => doc.addEventListener("DOMContentLoaded", r, { once: true }));
  return mount(doc, config, source.origin, source.key);
}
