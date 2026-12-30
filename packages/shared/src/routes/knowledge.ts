import { z } from "zod";
import {
  MAX_KNOWLEDGE_FILE_BYTES,
  MAX_KNOWLEDGE_TEXT_CHARS,
  MAX_KNOWLEDGE_TITLE_CHARS,
} from "../constants";
import {
  KNOWLEDGE_FILE_TYPES,
  type KnowledgeFileType,
  type KnowledgeSource,
} from "../domain";
import {
  idParamsSchema,
  idSchema,
  requiredText,
  type IdParams,
} from "./common";

/** The file type from the extension, or null if we don't accept it. */
export function getKnowledgeFileType(fileName: string): KnowledgeFileType | null {
  const name = fileName.trim();
  const lastDot = name.lastIndexOf(".");
  // A name like ".pdf" has an extension but no actual name.
  if (!/[^.]/.test(name.slice(0, Math.max(lastDot, 0)))) return null;
  const extension = name.slice(lastDot + 1).toLowerCase();
  return KNOWLEDGE_FILE_TYPES.find((type) => type === extension) ?? null;
}

/** POST /api/projects/:id/knowledge */
export const addKnowledgeTextParamsSchema = idParamsSchema;
export type AddKnowledgeTextParams = IdParams;
export const addKnowledgeTextBodySchema = z.object({
  title: requiredText(MAX_KNOWLEDGE_TITLE_CHARS),
  text: requiredText(MAX_KNOWLEDGE_TEXT_CHARS),
});
export type AddKnowledgeTextRequest = z.infer<typeof addKnowledgeTextBodySchema>;
export interface AddKnowledgeTextResponse {
  source: KnowledgeSource;
}

/** POST /api/projects/:id/knowledge/upload-url */
export const createUploadUrlParamsSchema = idParamsSchema;
export type CreateUploadUrlParams = IdParams;
export const createUploadUrlBodySchema = z.object({
  /** Becomes the source's title. */
  fileName: requiredText(MAX_KNOWLEDGE_TITLE_CHARS).refine(
    (name) => getKnowledgeFileType(name) !== null,
    { message: "Use a PDF, MD or TXT file" },
  ),
  /** Declared by the browser. `finalize` checks the real size. */
  sizeBytes: z.int().positive().max(MAX_KNOWLEDGE_FILE_BYTES),
});
export type CreateUploadUrlRequest = z.infer<typeof createUploadUrlBodySchema>;
export interface CreateUploadUrlResponse {
  source: KnowledgeSource;
  /** One-time signed URL. The browser uploads the file straight to it. */
  uploadUrl: string;
}

/** POST /api/projects/:id/knowledge/finalize */
export const finalizeUploadParamsSchema = idParamsSchema;
export type FinalizeUploadParams = IdParams;
export const finalizeUploadBodySchema = z.object({ sourceId: idSchema });
export type FinalizeUploadRequest = z.infer<typeof finalizeUploadBodySchema>;
export interface FinalizeUploadResponse {
  source: KnowledgeSource;
}

/** DELETE /api/knowledge/:id */
export const deleteKnowledgeParamsSchema = idParamsSchema;
export type DeleteKnowledgeParams = IdParams;
/** 204, no body. */
export type DeleteKnowledgeResponse = undefined;
