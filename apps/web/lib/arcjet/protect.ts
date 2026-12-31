import "server-only";
import arcjet, { detectPromptInjection, fixedWindow } from "@arcjet/next";
import { CHAT_RATE_LIMIT_PER_MINUTE } from "@repo/shared";

/** Requests per minute per route + public key + IP for `GET /api/widget/config`. */
export const CONFIG_RATE_LIMIT_PER_MINUTE = 60;
/** How long to wait for Arcjet before letting the request through. */
export const ARCJET_TIMEOUT_MS = 1500;

export type ProtectResult = { allowed: true } | { allowed: false; reason: "rate_limited" | "injection" };

/** The part of an Arcjet decision these helpers read. */
export interface DecisionLike {
  isDenied(): boolean;
  isErrored(): boolean;
  reason: { isRateLimit(): boolean; isPromptInjection(): boolean; message?: string };
}
/** The part of an Arcjet client these helpers use. Tests pass a fake. */
export interface Protector<Props> {
  protect(request: Request, props: Props): Promise<DecisionLike>;
}

type ConfigProps = { publicKey: string };
type ChatProps = { publicKey: string; detectPromptInjectionMessage: string };

// Counted per route (the path), per public key and per IP.
const CHARACTERISTICS = ["ip.src", "http.request.uri.path", "publicKey"] as const;

let configClient: Protector<ConfigProps> | null | undefined;
let chatClient: Protector<ChatProps> | null | undefined;

/** Null when ARCJET_KEY is missing: the helpers then fail open. Created once per process. */
function arcjetKey(): string | null {
  return process.env.ARCJET_KEY?.trim() || null;
}

function defaultConfigClient(): Protector<ConfigProps> | null {
  if (configClient === undefined) {
    const key = arcjetKey();
    configClient = key
      ? arcjet({
          key,
          characteristics: CHARACTERISTICS,
          rules: [fixedWindow({ mode: "LIVE", window: "1m", max: CONFIG_RATE_LIMIT_PER_MINUTE })],
        })
      : null;
  }
  return configClient;
}

function defaultChatClient(): Protector<ChatProps> | null {
  if (chatClient === undefined) {
    const key = arcjetKey();
    chatClient = key
      ? arcjet({
          key,
          characteristics: CHARACTERISTICS,
          rules: [
            fixedWindow({ mode: "LIVE", window: "1m", max: CHAT_RATE_LIMIT_PER_MINUTE }),
            detectPromptInjection({ mode: "LIVE" }),
          ],
        })
      : null;
  }
  return chatClient;
}

/**
 * Runs one Arcjet check. Fails open: a missing key, an error decision, a thrown error or
 * a timeout lets the request through and logs one line. The line never includes the
 * request's content.
 */
async function run<Props>(
  check: string,
  client: Protector<Props> | null,
  request: Request,
  props: Props,
): Promise<ProtectResult> {
  if (!client) {
    console.warn(`arcjet ${check}: ARCJET_KEY is not set; allowing the request`);
    return { allowed: true };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), ARCJET_TIMEOUT_MS);
    });
    const decision = await Promise.race([client.protect(request, props), timeout]);
    if (decision === "timeout") {
      console.warn(`arcjet ${check}: no decision within ${ARCJET_TIMEOUT_MS} ms; allowing the request`);
      return { allowed: true };
    }
    if (decision.isErrored()) {
      console.warn(`arcjet ${check}: error decision (${decision.reason.message ?? "no message"}); allowing the request`);
      return { allowed: true };
    }
    if (decision.isDenied()) {
      if (decision.reason.isRateLimit()) return { allowed: false, reason: "rate_limited" };
      if (decision.reason.isPromptInjection()) return { allowed: false, reason: "injection" };
      // A deny we don't expect from these rules: fail open, like an error.
      console.warn(`arcjet ${check}: denied for an unexpected reason; allowing the request`);
    }
    return { allowed: true };
  } catch (cause) {
    console.warn(`arcjet ${check}: ${cause instanceof Error ? cause.name : "error"}; allowing the request`);
    return { allowed: true };
  } finally {
    clearTimeout(timer);
  }
}

/** `GET /api/widget/config`: 60 per minute per route + public key + IP. */
export function protectConfig(
  request: Request,
  publicKey: string,
  client: Protector<ConfigProps> | null = defaultConfigClient(),
): Promise<ProtectResult> {
  return run("config", client, request, { publicKey });
}

/**
 * `POST /api/widget/chat` (P3K-T05): CHAT_RATE_LIMIT_PER_MINUTE per minute per route +
 * public key + IP, and prompt-injection detection on the message.
 * TODO(Phase 4): send PostHog's message_blocked event (reason) when this denies.
 */
export function protectChat(
  request: Request,
  publicKey: string,
  message: string,
  client: Protector<ChatProps> | null = defaultChatClient(),
): Promise<ProtectResult> {
  return run("chat", client, request, { publicKey, detectPromptInjectionMessage: message });
}
