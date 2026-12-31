import { describe, expect, test } from "vitest";
import { CHUNK_OVERLAP, CHUNK_SIZE, chunkText } from "./chunk";

/** A sentence of about `length` characters, ending in a full stop. */
const sentence = (n: number, length = 100) => {
  const head = `Sentence ${n} says`;
  return `${head}${" word".repeat(Math.max(0, Math.floor((length - head.length - 1) / 5)))}.`;
};
const paragraph = (from: number, count: number, length = 100) =>
  Array.from({ length: count }, (_, i) => sentence(from + i, length)).join(" ");

/** The longest suffix of `a` that starts `b`. */
function sharedEdge(a: string, b: string): string {
  for (let n = Math.min(a.length, b.length); n > 0; n--) if (b.startsWith(a.slice(-n))) return a.slice(-n);
  return "";
}

describe("chunkText", () => {
  test("empty or blank text gives no chunks", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText(" \n\n \t ")).toEqual([]);
  });

  test("short text is one chunk, unchanged", () => {
    expect(chunkText("Refunds within 30 days.\n\nSupport 9 to 5.")).toEqual([
      "Refunds within 30 days.\n\nSupport 9 to 5.",
    ]);
  });

  test("every chunk is at most 1,500 characters, and long text fills them", () => {
    const text = Array.from({ length: 40 }, (_, i) => paragraph(i * 10, 6)).join("\n\n");
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(5);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE);
    // All but the last are reasonably full.
    for (const chunk of chunks.slice(0, -1)) expect(chunk.length).toBeGreaterThan(CHUNK_SIZE / 2);
  });

  test("each chunk starts with up to 200 characters from the end of the one before, at a word", () => {
    const text = Array.from({ length: 20 }, (_, i) => paragraph(i * 10, 5)).join("\n\n");
    const chunks = chunkText(text);
    for (let i = 1; i < chunks.length; i++) {
      const edge = sharedEdge(chunks[i - 1]!, chunks[i]!);
      expect(edge.length, `chunk ${i}`).toBeGreaterThan(CHUNK_OVERLAP / 2);
      expect(edge.length, `chunk ${i}`).toBeLessThanOrEqual(CHUNK_OVERLAP);
      // Starts at a word: the character before the overlap in the previous chunk is a space or break.
      const before = chunks[i - 1]!.at(-edge.length - 1);
      expect(before === " " || before === "\n", `chunk ${i}`).toBe(true);
    }
  });

  test("no text is lost: every sentence appears in some chunk", () => {
    const sentences = Array.from({ length: 120 }, (_, i) => sentence(i));
    const chunks = chunkText(sentences.join(" "));
    for (const s of sentences) expect(chunks.some((c) => c.includes(s)), s).toBe(true);
  });

  test("splits between paragraphs when they fit", () => {
    const a = paragraph(0, 8); // ~800
    const b = paragraph(100, 8); // ~800: a + b is over 1,500
    const chunks = chunkText(`${a}\n\n${b}`);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toBe(a);
    expect(chunks[1]!.endsWith(b)).toBe(true);
  });

  test("a paragraph too long for one chunk splits between sentences", () => {
    const chunks = chunkText(paragraph(0, 40)); // ~4,000 characters, one paragraph
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) expect(chunk).toMatch(/\.$/);
  });

  test("a sentence too long for one chunk splits at spaces, never inside a word", () => {
    const long = `Start${" lengthyword".repeat(400)} end.`; // ~4,800 characters, no sentence break
    const chunks = chunkText(long);
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE);
      expect(chunk).toMatch(/^(Start|lengthyword)/);
      expect(chunk).toMatch(/(lengthyword|end\.)$/);
    }
  });

  test("a single word longer than a chunk is cut", () => {
    const chunks = chunkText("x".repeat(4000));
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE);
    expect(chunks.join("").replace(/[x\s]/g, "")).toBe("");
    expect(chunks.length).toBeGreaterThan(2);
  });

  test("single newlines inside a paragraph become spaces; blank lines stay paragraph breaks", () => {
    expect(chunkText("line one\nline two\n\n\nnext para")).toEqual(["line one line two\n\nnext para"]);
  });

  test("is pure: the same text gives the same chunks", () => {
    const text = Array.from({ length: 10 }, (_, i) => paragraph(i * 10, 7)).join("\n\n");
    expect(chunkText(text)).toEqual(chunkText(text));
  });
});
