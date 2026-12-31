/** Most characters in one chunk, overlap included. */
export const CHUNK_SIZE = 1500;
/** Up to this many characters from the end of a chunk start the next one. */
export const CHUNK_OVERLAP = 200;
/**
 * The most chunks one source may have: about 1.3 million characters of new text,
 * or roughly 400 pages. A longer source fails as "too long".
 */
export const MAX_CHUNKS_PER_SOURCE = 1000;

/**
 * The longest piece packed into a chunk. A chunk that starts with up to
 * CHUNK_OVERLAP characters of overlap, plus a separator, still fits one piece.
 */
const MAX_PIECE = CHUNK_SIZE - CHUNK_OVERLAP - 2;

interface Piece {
  text: string;
  /** What joins it to the piece before: a paragraph break, or a space inside one. */
  sep: "\n\n" | " ";
}

/** Splits text at whitespace into parts of at most `max` characters; a longer word is cut. */
function wrap(text: string, max: number): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    const cut = window.lastIndexOf(" ");
    // No space in reach (a very long word or URL): cut it.
    const at = cut > 0 ? cut : max;
    parts.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Sentence ends: ., ! or ? (with any closing quotes or brackets), then whitespace. */
const SENTENCE_END = /(?<=[.!?]["')\]]*)\s+/;

/** Paragraphs first; a paragraph too long for one piece is split into sentences, then at spaces. */
function toPieces(text: string): Piece[] {
  const pieces: Piece[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    // Single newlines inside a paragraph (wrapped lines, list items) become spaces.
    const flat = paragraph.replace(/\s+/g, " ").trim();
    if (!flat) continue;
    const parts =
      flat.length <= MAX_PIECE ? [flat] : flat.split(SENTENCE_END).flatMap((sentence) => wrap(sentence, MAX_PIECE));
    parts.forEach((part, i) => pieces.push({ text: part, sep: i === 0 ? "\n\n" : " " }));
  }
  return pieces;
}

/** The last CHUNK_OVERLAP characters of a chunk, starting at a word. */
function overlapOf(chunk: string): string {
  if (chunk.length <= CHUNK_OVERLAP) return chunk;
  const tail = chunk.slice(-CHUNK_OVERLAP);
  const start = tail.search(/\s/);
  return start === -1 ? tail : tail.slice(start).trimStart();
}

/**
 * Splits text into chunks of at most CHUNK_SIZE characters. Each chunk after the
 * first starts with up to CHUNK_OVERLAP characters from the end of the one before,
 * so a fact cut at a boundary is still whole in one chunk. Splits fall between
 * paragraphs where possible, then between sentences, then at spaces. Pure.
 */
export function chunkText(text: string): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const piece of toPieces(text)) {
    if (!current) {
      current = piece.text;
      continue;
    }
    const joined = current + piece.sep + piece.text;
    if (joined.length <= CHUNK_SIZE) {
      current = joined;
      continue;
    }
    chunks.push(current);
    const overlap = overlapOf(current);
    current = overlap ? overlap + piece.sep + piece.text : piece.text;
  }
  if (current) chunks.push(current);
  return chunks;
}
