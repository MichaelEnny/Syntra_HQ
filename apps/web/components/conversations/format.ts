import { DASHBOARD_PATH } from "../../lib/auth/routes";

/** A conversation or message time, e.g. "Dec 31, 2026, 10:05 PM". `timeZone` is for tests and the server. */
export function formatWhen(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
}

/** "1 message", "4 messages". */
export const messageCountLabel = (n: number) => `${n} ${n === 1 ? "message" : "messages"}`;

export const conversationsPath = (projectId: string) => `${DASHBOARD_PATH}/projects/${projectId}/conversations`;
export const threadPath = (projectId: string, conversationId: string) =>
  `${conversationsPath(projectId)}/${conversationId}`;
export const conversationsApiPath = (projectId: string, cursor?: string) =>
  `/api/projects/${projectId}/conversations${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`;
