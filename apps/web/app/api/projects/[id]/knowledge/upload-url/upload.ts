import type { Database } from "@repo/db";
import {
  KNOWLEDGE_SOURCE_STATUSES,
  KNOWLEDGE_SOURCE_TYPES,
  type KnowledgeFileType,
  type KnowledgeSource,
} from "@repo/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Helpers shared by the upload-url and finalize routes. */

// Defined once, in lib/knowledge/files.ts; re-exported for the upload routes.
export { KNOWLEDGE_BUCKET } from "../../../../../../lib/knowledge/files";

/**
 * The Content-Type to upload each file type with. The bucket accepts only these
 * (plus text/x-markdown). The browser must send this header with its PUT to the
 * signed URL, taken from the extension: browsers often report "" for .md files,
 * and Storage would refuse that.
 */
export const KNOWLEDGE_CONTENT_TYPES: Readonly<Record<KnowledgeFileType, string>> = {
  pdf: "application/pdf",
  md: "text/markdown",
  txt: "text/plain",
};

/** A PDF starts with these bytes. */
export const PDF_MAGIC = "%PDF-";

const MAX_SAFE_NAME_CHARS = 100;

/**
 * The file name as a safe last path segment: ASCII letters, digits, dot, dash and
 * underscore only, at most 100 characters, keeping the extension. Never empty.
 */
export function safeFileName(fileName: string, type: KnowledgeFileType): string {
  const name = fileName.trim();
  const base = name.slice(0, Math.max(name.lastIndexOf("."), 0));
  const safeBase = base
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, MAX_SAFE_NAME_CHARS - type.length - 1)
    .replace(/[.-]+$/, "");
  return `${safeBase || "file"}.${type}`;
}

/** `<projectId>/<random id>/<safe name>`: unique, and never chosen by the client. */
export function storageKeyFor(projectId: string, fileName: string, type: KnowledgeFileType): string {
  return `${projectId}/${crypto.randomUUID()}/${safeFileName(fileName, type)}`;
}

/** Whether the bytes start like a PDF. */
export function looksLikePdf(bytes: Uint8Array): boolean {
  return PDF_MAGIC.split("").every((char, i) => bytes[i] === char.charCodeAt(0));
}

interface SourceRow {
  id: string;
  project_id: string;
  title: string;
  type: string;
  status: string;
  created_at: string;
}

function toKnowledgeSource(row: SourceRow): KnowledgeSource {
  const type = KNOWLEDGE_SOURCE_TYPES.find((t) => t === row.type);
  const status = KNOWLEDGE_SOURCE_STATUSES.find((s) => s === row.status);
  if (!type || !status) throw new Error(`knowledge source ${row.id} has an unknown type or status`);
  return { id: row.id, projectId: row.project_id, title: row.title, type, status, createdAt: row.created_at };
}

/** Reads a source through the owner client, so RLS returns it only to its owner. */
export async function readOwnSource(owner: SupabaseClient<Database>, sourceId: string): Promise<KnowledgeSource> {
  const { data, error } = await owner
    .from("knowledge_sources")
    .select("id, project_id, title, type, status, created_at")
    .eq("id", sourceId)
    .maybeSingle();
  if (error) throw new Error(`read source failed: ${error.message}`);
  if (!data) throw new Error(`source ${sourceId} is not readable`);
  return toKnowledgeSource(data);
}
