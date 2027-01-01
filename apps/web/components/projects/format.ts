import { PLAN_LIMITS, type Plan } from "@repo/shared";

// UTC, so the server and the browser render the same text.
const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

/** "Dec 31, 2026" */
export const formatCreated = (iso: string) => DATE.format(new Date(iso));

export const installPath = (projectId: string) =>
  `/dashboard/projects/${encodeURIComponent(projectId)}/install`;

export const knowledgePath = (projectId: string) =>
  `/dashboard/projects/${encodeURIComponent(projectId)}/knowledge`;

export const customizePath = (projectId: string) =>
  `/dashboard/projects/${encodeURIComponent(projectId)}/customize`;

export const conversationsPath = (projectId: string) =>
  `/dashboard/projects/${encodeURIComponent(projectId)}/conversations`;

/** The limit message. PLAN_LIMITS is read for display only: the server enforces it. */
export function projectLimitMessage(plan: Plan): string {
  const limit = PLAN_LIMITS[plan].projects;
  return `Your plan allows ${limit} project${limit === 1 ? "" : "s"}.`;
}
