import { describe, expect, test } from "vitest";
import { conversationsApiPath, conversationsPath, formatWhen, messageCountLabel, threadPath } from "./format";

describe("format", () => {
  test("formatWhen: a readable time in the given zone; '' for junk", () => {
    expect(formatWhen("2026-12-31T22:05:00.123456+00:00", "UTC")).toBe("Dec 31, 2026, 10:05 PM");
    expect(formatWhen("not a time", "UTC")).toBe("");
  });

  test("messageCountLabel", () => {
    expect(messageCountLabel(1)).toBe("1 message");
    expect(messageCountLabel(0)).toBe("0 messages");
    expect(messageCountLabel(4)).toBe("4 messages");
  });

  test("paths, with the cursor encoded", () => {
    expect(conversationsPath("p1")).toBe("/dashboard/projects/p1/conversations");
    expect(threadPath("p1", "c1")).toBe("/dashboard/projects/p1/conversations/c1");
    expect(conversationsApiPath("p1")).toBe("/api/projects/p1/conversations");
    expect(conversationsApiPath("p1", "a+b/c=")).toBe("/api/projects/p1/conversations?cursor=a%2Bb%2Fc%3D");
  });
});
