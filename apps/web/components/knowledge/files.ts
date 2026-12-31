import { MAX_KNOWLEDGE_FILE_BYTES, getKnowledgeFileType, type KnowledgeFileType } from "@repo/shared";
import { KNOWLEDGE_CONTENT_TYPES } from "../../app/api/projects/[id]/knowledge/upload-url/upload";

/** For the file picker. The server checks again; this only gives a nicer message sooner. */
export const ACCEPT = ".pdf,.md,.txt,application/pdf,text/markdown,text/plain";

export type FileCheck =
  | { ok: true; type: KnowledgeFileType; contentType: string }
  | { ok: false; message: string };

/**
 * Checks a picked file's extension and size before anything is sent. The
 * Content-Type comes from the extension, never `file.type`: browsers often report
 * "" for .md, and Storage refuses that (P3K-T08).
 */
export function checkFile(file: { name: string; size: number }): FileCheck {
  const type = getKnowledgeFileType(file.name);
  if (!type) return { ok: false, message: "Use a PDF, Markdown (.md) or text (.txt) file." };
  if (file.size === 0) return { ok: false, message: "That file is empty." };
  if (file.size > MAX_KNOWLEDGE_FILE_BYTES) {
    return { ok: false, message: `That file is larger than ${MAX_KNOWLEDGE_FILE_BYTES / 1024 / 1024} MB.` };
  }
  return { ok: true, type, contentType: KNOWLEDGE_CONTENT_TYPES[type] };
}
