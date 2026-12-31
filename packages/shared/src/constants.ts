export const APP_NAME = "Askwell";

export const PUBLIC_KEY_PREFIX = "pk_";
export const MAX_PUBLIC_KEY_CHARS = 64;

/** 10 MB. The `knowledge` bucket enforces the same limit. */
export const MAX_KNOWLEDGE_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_KNOWLEDGE_TITLE_CHARS = 200;
export const MAX_KNOWLEDGE_TEXT_CHARS = 100_000;

export const MAX_MESSAGE_CHARS = 1_000;
/** Per public key + IP. */
export const CHAT_RATE_LIMIT_PER_MINUTE = 20;

export const MAX_PROJECT_NAME_CHARS = 100;
export const MAX_WIDGET_LABEL_CHARS = 40;
export const MAX_WIDGET_HEADER_CHARS = 60;

export const CONVERSATIONS_PAGE_SIZE = 50;

/** Below this viewport width (px) the widget panel goes full screen. */
export const EMBED_MOBILE_BREAKPOINT_PX = 480;
