import {
  KNOWLEDGE_SOURCE_STATUSES,
  KNOWLEDGE_SOURCE_TYPES,
  PLAN_LIMITS,
  type KnowledgeSource,
  type KnowledgeSourceStatus,
  type KnowledgeSourceType,
  type Plan,
} from "@repo/shared";

/** The columns a KnowledgeSource is built from. */
export const SOURCE_COLUMNS = "id, project_id, title, type, status, created_at";

export interface SourceRow {
  id: string;
  project_id: string;
  title: string;
  type: string;
  status: string;
  created_at: string;
}

export function toKnowledgeSource(row: SourceRow): KnowledgeSource {
  const type = KNOWLEDGE_SOURCE_TYPES.find((t) => t === row.type);
  const status = KNOWLEDGE_SOURCE_STATUSES.find((s) => s === row.status);
  if (!type || !status) throw new Error(`knowledge source ${row.id} has an unknown type or status`);
  return { id: row.id, projectId: row.project_id, title: row.title, type, status, createdAt: row.created_at };
}

/** §6.4: `uploading` shows as processing. */
export const STATUS_LABELS: Readonly<Record<KnowledgeSourceStatus, string>> = {
  uploading: "Processing",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
};

export const TYPE_LABELS: Readonly<Record<KnowledgeSourceType, string>> = {
  text: "Pasted text",
  pdf: "PDF",
  md: "Markdown",
  txt: "Text file",
};

/**
 * How long an upload may stay `uploading`. After this, claim_knowledge_source
 * refuses it as expired (supabase/migrations/20261231214213_knowledge_bucket_and_claim.sql,
 * `created_at >= now() - interval '2 hours'`), so it can never finish. Keep the two in step.
 */
export const UPLOAD_EXPIRY_MS = 2 * 60 * 60 * 1000;

export const ABANDONED_UPLOAD_HINT = "Upload didn’t finish. Delete it and upload again.";

/** An upload that was reserved but never finished in time: it can only be deleted. */
export const isAbandoned = (source: KnowledgeSource, now: number = Date.now()) =>
  source.status === "uploading" && now - Date.parse(source.createdAt) > UPLOAD_EXPIRY_MS;

/** Still being worked on: the list keeps refreshing while any source is. */
export const isInProgress = (source: KnowledgeSource, now: number = Date.now()) =>
  source.status === "processing" || (source.status === "uploading" && !isAbandoned(source, now));

export interface DisplayStatus {
  label: string;
  tone: "ready" | "processing" | "failed";
  hint?: string;
}

/** What the list shows for a source: §6.4, plus abandoned uploads as Failed. */
export function displayStatus(source: KnowledgeSource, now: number = Date.now()): DisplayStatus {
  if (isAbandoned(source, now)) return { label: STATUS_LABELS.failed, tone: "failed", hint: ABANDONED_UPLOAD_HINT };
  const tone = source.status === "ready" ? "ready" : source.status === "failed" ? "failed" : "processing";
  return { label: STATUS_LABELS[source.status], tone };
}

/** The limit message. PLAN_LIMITS is read for display only: the server enforces it. */
export function sourceLimitMessage(plan: Plan): string {
  const limit = PLAN_LIMITS[plan].knowledgeSources;
  return `Your plan allows ${limit} source${limit === 1 ? "" : "s"} per project.`;
}
