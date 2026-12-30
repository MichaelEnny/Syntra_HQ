import { z } from "zod";
import { MAX_PUBLIC_KEY_CHARS, PUBLIC_KEY_PREFIX } from "../constants";

export const idSchema = z.uuid();

/** Identifies a project. It grants no owner rights. */
export const publicKeySchema = z
  .string()
  .max(MAX_PUBLIC_KEY_CHARS)
  .regex(new RegExp(`^${PUBLIC_KEY_PREFIX}[A-Za-z0-9_-]+$`));

/** Path params of every `/:id` route. */
export const idParamsSchema = z.object({ id: idSchema });
export type IdParams = z.infer<typeof idParamsSchema>;

/** Trimmed, never empty. */
export const requiredText = (maxChars: number) =>
  z.string().trim().min(1).max(maxChars);
