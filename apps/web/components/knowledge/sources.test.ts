import type { KnowledgeSource } from "@repo/shared";
import { describe, expect, test } from "vitest";
import { ABANDONED_UPLOAD_HINT, UPLOAD_EXPIRY_MS, displayStatus, isAbandoned, isInProgress } from "./sources";

const NOW = Date.parse("2026-12-31T12:00:00.000Z");
const MIN = 60 * 1000;
const at = (status: KnowledgeSource["status"], ageMs: number): KnowledgeSource => ({
  id: "00000000-0000-4000-9000-000000000001",
  projectId: "00000000-0000-4000-8000-000000000001",
  title: "Guide",
  type: "pdf",
  status,
  createdAt: new Date(NOW - ageMs).toISOString(),
});

describe("abandoned uploads", () => {
  test("the cut-off is 2 hours, the same as claim_knowledge_source", () => {
    expect(UPLOAD_EXPIRY_MS).toBe(120 * MIN);
  });

  test("uploading at 1 h 59 min: Processing, and still in progress", () => {
    const source = at("uploading", 119 * MIN);
    expect(isAbandoned(source, NOW)).toBe(false);
    expect(isInProgress(source, NOW)).toBe(true);
    expect(displayStatus(source, NOW)).toEqual({ label: "Processing", tone: "processing" });
  });

  test("uploading at exactly 2 h: the claim would still accept it, so still Processing", () => {
    expect(isAbandoned(at("uploading", 120 * MIN), NOW)).toBe(false);
  });

  test("uploading at 2 h 1 min: Failed with the hint, and not in progress", () => {
    const source = at("uploading", 121 * MIN);
    expect(isAbandoned(source, NOW)).toBe(true);
    expect(isInProgress(source, NOW)).toBe(false);
    expect(displayStatus(source, NOW)).toEqual({ label: "Failed", tone: "failed", hint: ABANDONED_UPLOAD_HINT });
    expect(ABANDONED_UPLOAD_HINT).toBe("Upload didn’t finish. Delete it and upload again.");
  });

  test("processing is unaffected by age: Processing and in progress, even after days", () => {
    for (const age of [1 * MIN, 121 * MIN, 3 * 24 * 60 * MIN]) {
      const source = at("processing", age);
      expect(isAbandoned(source, NOW)).toBe(false);
      expect(isInProgress(source, NOW)).toBe(true);
      expect(displayStatus(source, NOW)).toEqual({ label: "Processing", tone: "processing" });
    }
  });

  test("ready and failed are unaffected and never in progress", () => {
    expect(displayStatus(at("ready", 500 * MIN), NOW)).toEqual({ label: "Ready", tone: "ready" });
    expect(displayStatus(at("failed", 500 * MIN), NOW)).toEqual({ label: "Failed", tone: "failed" });
    expect(isInProgress(at("ready", MIN), NOW)).toBe(false);
    expect(isInProgress(at("failed", MIN), NOW)).toBe(false);
  });
});
