import { readFile } from "node:fs/promises";
import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { extractText, normalizeText } = await import("./extract");

const fixture = async (name: string) => new Uint8Array(await readFile(new URL(`./__fixtures__/${name}`, import.meta.url)));
const utf8 = (text: string) => new TextEncoder().encode(text);

describe("extractText", () => {
  test("a real PDF goes through unpdf, one paragraph per page", async () => {
    expect(await extractText("pdf", await fixture("sample.pdf"))).toEqual({
      ok: true,
      text: "Askwell returns policy.\nRefunds are accepted within 30 days.\n\nSupport hours are 9am to 5pm.",
    });
  });

  test("a PDF with no text is empty", async () => {
    expect(await extractText("pdf", await fixture("blank.pdf"))).toEqual({ ok: false, reason: "empty" });
  });

  test("bytes that aren't a PDF are unreadable, with no parser details", async () => {
    const result = await extractText("pdf", utf8("not a pdf at all"));
    expect(result).toEqual({ ok: false, reason: "unreadable" });
  });

  test.each(["md", "txt"] as const)("%s is decoded as UTF-8", async (type) => {
    expect(await extractText(type, utf8("# Café\r\n\r\nPrices in € and ✓."))).toEqual({
      ok: true,
      text: "# Café\n\nPrices in € and ✓.",
    });
  });

  test("a UTF-8 byte order mark is dropped", async () => {
    expect(await extractText("txt", new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("Hello")]))).toEqual({
      ok: true,
      text: "Hello",
    });
  });

  test("invalid UTF-8 is unreadable", async () => {
    expect(await extractText("txt", new Uint8Array([0x48, 0xff, 0xfe, 0x49]))).toEqual({
      ok: false,
      reason: "unreadable",
    });
  });

  test.each(["", "   \n\n\t "])("blank text (%j) is empty", async (text) => {
    expect(await extractText("md", utf8(text))).toEqual({ ok: false, reason: "empty" });
  });

  test("the caller's bytes are left usable (pdf.js detaches the buffer it gets)", async () => {
    const bytes = await fixture("sample.pdf");
    await extractText("pdf", bytes);
    expect(bytes.byteLength).toBeGreaterThan(0);
  });
});

describe("normalizeText", () => {
  test("removes NUL characters, which Postgres text can't hold", () => {
    expect(normalizeText("a\u0000b")).toBe("ab");
  });

  test("unifies newlines, drops trailing spaces and extra blank lines", () => {
    expect(normalizeText("  a  \r\nb\r\r\n\n\n\nc  ")).toBe("a\nb\n\nc");
  });
});
