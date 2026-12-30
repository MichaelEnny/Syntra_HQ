import { z } from "zod";
import { MAX_MESSAGE_CHARS } from "../constants";
import type { WidgetConfig } from "../domain";
import { idSchema, publicKeySchema, requiredText } from "./common";

/** GET /api/widget/config */
export const getWidgetConfigQuerySchema = z.object({ key: publicKeySchema });
export type GetWidgetConfigQuery = z.infer<typeof getWidgetConfigQuerySchema>;
export interface GetWidgetConfigResponse {
  /** Plan already applied: Free gets the defaults. */
  config: WidgetConfig;
}

/** POST /api/widget/chat */
export const postChatBodySchema = z.object({
  key: publicKeySchema,
  visitorId: idSchema,
  conversationId: idSchema.optional(),
  message: requiredText(MAX_MESSAGE_CHARS),
});
export type PostChatRequest = z.infer<typeof postChatBodySchema>;
export interface PostChatResponse {
  conversationId: string;
  /** Untrusted text. Render it as text, never as HTML. */
  reply: string;
}
