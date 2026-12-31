import { PLAN_LIMITS } from "@repo/shared";
import { describe, expect, test } from "vitest";
import { currentUsage, formatResetDate, monthStartUtc, nextResetUtc, quotaNote, usageLabel } from "./usage";

const NOW = new Date("2026-12-31T22:30:00Z");
const project = (messagesUsed: number, periodStart: string) => ({ messagesUsed, periodStart });

describe("currentUsage", () => {
  test("same month: messages_used, against the plan's limit", () => {
    expect(currentUsage(project(37, "2026-12-01T00:00:00+00:00"), "free", NOW)).toEqual({
      used: 37,
      limit: PLAN_LIMITS.free.messagesPerMonth,
      atLimit: false,
      resetsAt: "2027-01-01T00:00:00.000Z",
    });
    expect(currentUsage(project(37, "2026-12-01T00:00:00+00:00"), "pro", NOW).limit).toBe(PLAN_LIMITS.pro.messagesPerMonth);
  });

  test("previous month: shows 0 (the lazy reset hasn't run yet)", () => {
    expect(currentUsage(project(100, "2026-11-01T00:00:00+00:00"), "free", NOW)).toMatchObject({ used: 0, atLimit: false });
    // One microsecond-ish before the month starts still counts as last month.
    expect(currentUsage(project(5, "2026-11-30T23:59:59.999+00:00"), "free", NOW).used).toBe(0);
    // A new project's period_start is its creation time this month.
    expect(currentUsage(project(3, "2026-12-15T09:00:00.123456+00:00"), "free", NOW).used).toBe(3);
  });

  test("the month boundary is UTC: 00:30 on Jan 1 in UTC is a new month even if it's still Dec 31 locally", () => {
    const jan1 = new Date("2027-01-01T00:30:00Z");
    expect(currentUsage(project(50, "2026-12-01T00:00:00Z"), "free", jan1).used).toBe(0);
    expect(currentUsage(project(1, "2027-01-01T00:10:00Z"), "free", jan1).used).toBe(1);
  });

  test("at and over the limit", () => {
    const limit = PLAN_LIMITS.free.messagesPerMonth;
    expect(currentUsage(project(limit - 1, "2026-12-01T00:00:00Z"), "free", NOW).atLimit).toBe(false);
    expect(currentUsage(project(limit, "2026-12-01T00:00:00Z"), "free", NOW).atLimit).toBe(true);
    // Over: a downgrade from Pro leaves more than the Free limit counted.
    expect(currentUsage(project(limit + 400, "2026-12-01T00:00:00Z"), "free", NOW)).toMatchObject({ used: limit + 400, atLimit: true });
  });

  test("a bad period_start counts as nothing this month", () => {
    expect(currentUsage(project(9, "not a date"), "free", NOW).used).toBe(0);
  });
});

describe("the reset date", () => {
  test("the 1st of next month, 00:00 UTC; December rolls into January", () => {
    expect(nextResetUtc(NOW).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(nextResetUtc(new Date("2027-01-31T23:59:59Z")).toISOString()).toBe("2027-02-01T00:00:00.000Z");
    expect(nextResetUtc(new Date("2027-02-01T00:00:00Z")).toISOString()).toBe("2027-03-01T00:00:00.000Z");
    expect(monthStartUtc(NOW).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  test("shown as a date in UTC", () => {
    expect(formatResetDate(currentUsage(project(0, "2026-12-01T00:00:00Z"), "free", NOW))).toBe("January 1, 2027");
  });
});

describe("text", () => {
  test("the label", () => {
    expect(usageLabel(currentUsage(project(37, "2026-12-01T00:00:00Z"), "free", NOW))).toBe("37 / 100 messages this month");
    expect(usageLabel(currentUsage(project(1234, "2026-12-01T00:00:00Z"), "pro", NOW))).toBe("1,234 / 2,000 messages this month");
  });

  test("the quota note appears only at or over the limit", () => {
    expect(quotaNote(currentUsage(project(99, "2026-12-01T00:00:00Z"), "free", NOW))).toBeNull();
    expect(quotaNote(currentUsage(project(100, "2026-12-01T00:00:00Z"), "free", NOW))).toBe(
      "The widget is showing the quota message until January 1, 2027.",
    );
  });
});
