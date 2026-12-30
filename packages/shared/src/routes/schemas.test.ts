import { describe, expect, test } from "vitest";
import type { z } from "zod";
import * as shared from "../index";

const id = "3f0c1a52-7c1e-4b8e-9d64-0a5b7f2c9e11";
const key = "pk_abc123";
const x = (length: number) => "x".repeat(length);
const max = shared.MAX_KNOWLEDGE_FILE_BYTES;
const chat = { key, visitorId: id, message: "Hi" };

const cases: Record<string, { schema: z.ZodType; valid: unknown[]; invalid: unknown[] }> = {
  idParams: {
    schema: shared.idParamsSchema,
    valid: [{ id }],
    invalid: [{}, { id: "1" }],
  },
  getWidgetConfigQuery: {
    schema: shared.getWidgetConfigQuerySchema,
    valid: [{ key }, { key: `pk_${x(61)}` }],
    invalid: [{}, { key: "abc123" }, { key: "pk_" }, { key: "pk_a b" }, { key: `pk_${x(62)}` }],
  },
  postChatBody: {
    schema: shared.postChatBodySchema,
    valid: [chat, { ...chat, conversationId: id }, { ...chat, message: x(1000) }],
    invalid: [
      { ...chat, message: x(1001) },
      { ...chat, message: "   " },
      { ...chat, visitorId: "me" },
      { ...chat, conversationId: "1" },
      { ...chat, key: "nope" },
    ],
  },
  createProjectBody: {
    schema: shared.createProjectBodySchema,
    valid: [{ name: "Shop" }, { name: x(100) }],
    invalid: [{}, { name: " " }, { name: x(101) }],
  },
  updateProjectBody: {
    schema: shared.updateProjectBodySchema,
    valid: [{ name: "Shop" }, { name: x(100) }],
    invalid: [{}, { name: "" }, { name: x(101) }],
  },
  updateConfigBody: {
    schema: shared.updateConfigBodySchema,
    valid: [
      shared.DEFAULT_WIDGET_CONFIG,
      { buttonColor: "#1aB2c3" },
      ...shared.WIDGET_POSITIONS.map((position) => ({ position })),
      ...shared.WIDGET_ANIMATIONS.map((animation) => ({ animation })),
      { label: x(40), headerText: x(60), showBadge: false },
    ],
    invalid: [
      {},
      { label: undefined },
      { buttonColor: "red" },
      { buttonColor: "#fff" },
      { buttonColor: "#00000g" },
      { buttonColor: "#000000;" },
      { position: "center" },
      { animation: "spin" },
      { label: x(41) },
      { headerText: x(61) },
      { showBadge: "no" },
      { label: "Hi", plan: "pro" },
    ],
  },
  addKnowledgeTextBody: {
    schema: shared.addKnowledgeTextBodySchema,
    valid: [{ title: "FAQ", text: "Hi" }, { title: x(200), text: x(100_000) }],
    invalid: [
      { title: "", text: "Hi" },
      { title: x(201), text: "Hi" },
      { title: "FAQ", text: " " },
      { title: "FAQ", text: x(100_001) },
    ],
  },
  createUploadUrlBody: {
    schema: shared.createUploadUrlBodySchema,
    valid: [
      { fileName: "guide.pdf", sizeBytes: max },
      { fileName: "README.MD", sizeBytes: 1 },
      { fileName: "v1.2 notes.txt", sizeBytes: 1 },
      { fileName: "guide..pdf", sizeBytes: 1 },
    ],
    invalid: [
      { fileName: "guide.pdf", sizeBytes: max + 1 },
      { fileName: "guide.pdf", sizeBytes: 0 },
      { fileName: "guide.pdf", sizeBytes: 1.5 },
      { fileName: "guide.pdf.exe", sizeBytes: 1 },
      { fileName: "pdf", sizeBytes: 1 },
      { fileName: ".pdf", sizeBytes: 1 },
      { fileName: "..pdf", sizeBytes: 1 },
      { fileName: "guide.", sizeBytes: 1 },
      { fileName: `${x(197)}.pdf`, sizeBytes: 1 },
    ],
  },
  finalizeUploadBody: {
    schema: shared.finalizeUploadBodySchema,
    valid: [{ sourceId: id }],
    invalid: [{}, { sourceId: "1" }],
  },
  listConversationsQuery: {
    schema: shared.listConversationsQuerySchema,
    valid: [{}, { cursor: "abc" }, { cursor: x(200) }],
    invalid: [{ cursor: "" }, { cursor: x(201) }],
  },
};

const show = (value: unknown) => (JSON.stringify(value) ?? "undefined").slice(0, 80);

describe.each(Object.entries(cases))("%s", (_name, { schema, valid, invalid }) => {
  test.each(valid.map((input) => [show(input), input]))("accepts %s", (_label, input) => {
    expect(schema.safeParse(input).success).toBe(true);
  });
  test.each(invalid.map((input) => [show(input), input]))("refuses %s", (_label, input) => {
    expect(schema.safeParse(input).success).toBe(false);
  });
});

test("text is trimmed before its length is checked", () => {
  const message = `  ${x(1000)}\n`;
  expect(shared.postChatBodySchema.parse({ ...chat, message }).message).toBe(x(1000));
});

test("getKnowledgeFileType reads the last extension", () => {
  expect(shared.getKnowledgeFileType("a.PDF")).toBe("pdf");
  expect(shared.getKnowledgeFileType("a.pdf.md")).toBe("md");
  expect(shared.getKnowledgeFileType("a.docx")).toBeNull();
  expect(shared.getKnowledgeFileType("txt")).toBeNull();
});
