export const WIDGET_POSITIONS = [
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
] as const;
export type WidgetPosition = (typeof WIDGET_POSITIONS)[number];

export const WIDGET_ANIMATIONS = ["fade", "slide", "scale"] as const;
export type WidgetAnimation = (typeof WIDGET_ANIMATIONS)[number];

export interface WidgetConfig {
  /** `#rrggbb` */
  buttonColor: string;
  position: WidgetPosition;
  label: string;
  animation: WidgetAnimation;
  headerText: string;
  showBadge: boolean;
}

/**
 * The stored config of a new project. The `widget_configs` column defaults must
 * match these values.
 *
 * The badge is stored as hidden, but Free always shows it, whatever is stored.
 * Pro uses the stored value: hidden until the owner switches it on, so the badge
 * disappears on upgrade. `applyPlanToConfig` applies this rule.
 */
export const DEFAULT_WIDGET_CONFIG: Readonly<WidgetConfig> = {
  buttonColor: "#000000",
  position: "bottom-right",
  label: "Chat with us",
  animation: "fade",
  headerText: "Chat with us",
  showBadge: false,
};

/** Every `...At` field and `periodStart` is an ISO 8601 string. */
export interface Project {
  id: string;
  ownerId: string;
  name: string;
  publicKey: string;
  messagesUsed: number;
  periodStart: string;
  createdAt: string;
}

export const KNOWLEDGE_FILE_TYPES = ["pdf", "md", "txt"] as const;
export type KnowledgeFileType = (typeof KNOWLEDGE_FILE_TYPES)[number];

export const KNOWLEDGE_SOURCE_TYPES = ["text", ...KNOWLEDGE_FILE_TYPES] as const;
export type KnowledgeSourceType = (typeof KNOWLEDGE_SOURCE_TYPES)[number];

export const KNOWLEDGE_SOURCE_STATUSES = [
  "uploading",
  "processing",
  "ready",
  "failed",
] as const;
export type KnowledgeSourceStatus = (typeof KNOWLEDGE_SOURCE_STATUSES)[number];

/** Leaves out `storage_key` on purpose: it never reaches the client. */
export interface KnowledgeSource {
  id: string;
  projectId: string;
  title: string;
  type: KnowledgeSourceType;
  status: KnowledgeSourceStatus;
  createdAt: string;
}

export interface Conversation {
  id: string;
  projectId: string;
  visitorId: string;
  createdAt: string;
}

export const MESSAGE_ROLES = ["visitor", "bot"] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  /** Untrusted text. Render it as text, never as HTML. */
  body: string;
  createdAt: string;
}
