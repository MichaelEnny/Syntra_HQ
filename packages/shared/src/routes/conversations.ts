import { z } from "zod";
import type { Conversation, Message } from "../domain";
import { idParamsSchema, type IdParams } from "./common";

export interface ConversationSummary extends Conversation {
  /** Untrusted text. Render it as text, never as HTML. */
  firstMessagePreview: string;
  messageCount: number;
}

/** GET /api/projects/:id/conversations */
export const listConversationsParamsSchema = idParamsSchema;
export type ListConversationsParams = IdParams;
export const listConversationsQuerySchema = z.object({
  /** `nextCursor` from the previous page. Clients never build one. */
  cursor: z.string().min(1).max(200).optional(),
});
export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;
export interface ListConversationsResponse {
  /** Newest first, `CONVERSATIONS_PAGE_SIZE` at most. */
  conversations: ConversationSummary[];
  /** Null on the last page. */
  nextCursor: string | null;
}

/** GET /api/conversations/:id */
export const getConversationParamsSchema = idParamsSchema;
export type GetConversationParams = IdParams;
export interface GetConversationResponse {
  conversation: Conversation;
  /** Oldest first. */
  messages: Message[];
}
