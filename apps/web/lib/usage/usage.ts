import { PLAN_LIMITS, type Plan, type Project } from "@repo/shared";

export interface Usage {
  /** Messages counted this UTC month. */
  used: number;
  /** PLAN_LIMITS[plan].messagesPerMonth. Display only: consume_message enforces it. */
  limit: number;
  /** At or over the limit: the widget is showing the quota message. */
  atLimit: boolean;
  /** When the count resets: 00:00 UTC on the 1st of next month (ISO). */
  resetsAt: string;
}

/** 00:00 UTC on the 1st of `now`'s month. */
export function monthStartUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** 00:00 UTC on the 1st of the month after `now`'s (December rolls into January). */
export function nextResetUtc(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

/**
 * This month's usage for a project. Matches consume_message's lazy reset: a
 * period_start before this UTC month means nothing is counted yet this month, so 0,
 * even though messages_used still holds last month's number until the next message.
 */
export function currentUsage(
  project: Pick<Project, "messagesUsed" | "periodStart">,
  plan: Plan,
  now: Date,
): Usage {
  const periodStart = new Date(project.periodStart);
  const thisMonth = !Number.isNaN(periodStart.getTime()) && periodStart >= monthStartUtc(now);
  const used = thisMonth ? Math.max(0, project.messagesUsed) : 0;
  const limit = PLAN_LIMITS[plan].messagesPerMonth;
  return { used, limit, atLimit: used >= limit, resetsAt: nextResetUtc(now).toISOString() };
}

// UTC, like the reset itself, so the server and the browser render the same text.
const NUMBER = new Intl.NumberFormat("en");
const DATE = new Intl.DateTimeFormat("en", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "37 / 100 messages this month" */
export const usageLabel = (usage: Usage) =>
  `${NUMBER.format(usage.used)} / ${NUMBER.format(usage.limit)} messages this month`;

/** "January 1, 2027" */
export const formatResetDate = (usage: Usage) => DATE.format(new Date(usage.resetsAt));

/** The note shown at or over the limit, else null. */
export const quotaNote = (usage: Usage): string | null =>
  usage.atLimit ? `The widget is showing the quota message until ${formatResetDate(usage)}.` : null;
