import { MAX_KNOWLEDGE_FILE_BYTES } from "@repo/shared";
import { describe, expect, test } from "vitest";
import { checkFile } from "./files";

describe("checkFile", () => {
  test.each([
    ["policy.pdf", "pdf", "application/pdf"],
    ["notes.md", "md", "text/markdown"],
    ["NOTES.TXT", "txt", "text/plain"],
  ])("%s is accepted as %s, with Content-Type %s from the extension", (name, type, contentType) => {
    expect(checkFile({ name, size: 100 })).toEqual({ ok: true, type, contentType });
  });

  test.each(["report.docx", "photo.png", "README", ".pdf", "archive.pdf.zip"])("%s is refused with a clear message", (name) => {
    expect(checkFile({ name, size: 100 })).toEqual({
      ok: false,
      message: "Use a PDF, Markdown (.md) or text (.txt) file.",
    });
  });

  test("over 10 MB is refused; exactly 10 MB is fine", () => {
    expect(checkFile({ name: "a.pdf", size: MAX_KNOWLEDGE_FILE_BYTES + 1 })).toEqual({
      ok: false,
      message: "That file is larger than 10 MB.",
    });
    expect(checkFile({ name: "a.pdf", size: MAX_KNOWLEDGE_FILE_BYTES }).ok).toBe(true);
  });

  test("an empty file is refused", () => {
    expect(checkFile({ name: "a.txt", size: 0 })).toEqual({ ok: false, message: "That file is empty." });
  });
});
