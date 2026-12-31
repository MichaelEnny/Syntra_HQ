import { PLAN_LIMITS } from "@repo/shared";
import { expect, test } from "vitest";
import { planFeatures } from "./pricing";

test("free lists its limits from PLAN_LIMITS", () => {
  const f = planFeatures("free");
  expect(f[2]).toBe(
    `${PLAN_LIMITS.free.knowledgeSources} knowledge sources per project (files or pasted text)`,
  );
  expect(f).toContain("Button position: bottom right");
  expect(f).toContain("Open animation: fade only");
  expect(f).toContain("“Powered by” badge shown");
});

test("pro lists its limits from PLAN_LIMITS", () => {
  const f = planFeatures("pro");
  expect(f[1]).toBe(
    `${PLAN_LIMITS.pro.messagesPerMonth.toLocaleString("en-US")} messages a month per project`,
  );
  expect(f).toContain("Button in any corner");
  expect(f).toContain("Open animation: fade, slide, scale");
  expect(f).toContain("Hide the “Powered by” badge");
});
