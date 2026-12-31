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

/** Still being worked on: the list keeps refreshing while any source is. */
export const isInProgress = (source: KnowledgeSource) =>
  source.status === "uploading" || source.status === "processing";

/** The limit message. PLAN_LIMITS is read for display only: the server enforces it. */
export function sourceLimitMessage(plan: Plan): string {
  const limit = PLAN_LIMITS[plan].knowledgeSources;
  return `Your plan allows ${limit} source${limit === 1 ? "" : "s"} per project.`;
}
