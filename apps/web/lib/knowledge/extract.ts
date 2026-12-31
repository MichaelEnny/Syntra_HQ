import "server-only";
import type { KnowledgeFileType } from "@repo/shared";
import { extractText as extractPdfText } from "unpdf";

export type ExtractFailure = "empty" | "unreadable";
export type ExtractResult = { ok: true; text: string } | { ok: false; reason: ExtractFailure };

/**
 * Tidies extracted text: one newline style, no NUL characters (Postgres text can't
 * hold them, and PDFs sometimes produce them), no trailing spaces, at most one
 * blank line in a row.
 */
export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  // A copy: pdf.js takes ownership of (detaches) the buffer it's given.
  const { text: pages } = await extractPdfText(new Uint8Array(bytes), { mergePages: false });
  // Each page is its own paragraph, so chunking can split between pages.
  return pages.join("\n\n");
}

/**
 * The text of an uploaded file. PDF through unpdf; Markdown and TXT as UTF-8.
 * Never throws: a file with no text is "empty", and one that can't be parsed or
 * decoded is "unreadable". The parser's error isn't returned, so nothing about the
 * file leaks to the caller.
 */
export async function extractText(type: KnowledgeFileType, bytes: Uint8Array): Promise<ExtractResult> {
  let raw: string;
  try {
    raw = type === "pdf" ? await readPdf(bytes) : new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const text = normalizeText(raw);
  return text ? { ok: true, text } : { ok: false, reason: "empty" };
}
