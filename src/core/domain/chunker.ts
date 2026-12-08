import type { ParsedSection } from "./document.js";

export interface ChunkingOptions {
  /** Target upper bound for a chunk, in characters (~4 chars per token). */
  maxChars: number;
  /** Characters of the previous chunk repeated at the start of the next one (same section only). */
  overlapChars: number;
}

export const DEFAULT_CHUNKING: ChunkingOptions = { maxChars: 1200, overlapChars: 200 };

export interface DraftChunk {
  text: string;
  heading?: string;
  page?: number;
}

/**
 * Splits parsed sections into retrieval-sized chunks.
 *
 * Strategy: never cross a section boundary (a heading or a PDF page), pack whole
 * paragraphs greedily up to `maxChars`, fall back to sentences and then hard cuts
 * for oversized paragraphs, and carry a small overlap so facts that straddle a
 * boundary remain retrievable.
 */
export function chunkSections(
  sections: readonly ParsedSection[],
  options: ChunkingOptions = DEFAULT_CHUNKING,
): DraftChunk[] {
  if (options.overlapChars >= options.maxChars) {
    throw new Error("overlapChars must be smaller than maxChars");
  }
  const result: DraftChunk[] = [];

  for (const section of sections) {
    const pieces = splitIntoPieces(section.text, options.maxChars);
    let current = "";
    const flush = () => {
      const text = current.trim();
      if (text) result.push({ text, heading: section.heading, page: section.page });
    };

    for (const piece of pieces) {
      const candidate = current ? `${current}\n\n${piece}` : piece;
      if (candidate.length <= options.maxChars) {
        current = candidate;
        continue;
      }
      flush();
      const overlap = tail(current, options.overlapChars);
      current = overlap && overlap.length + piece.length + 2 <= options.maxChars ? `${overlap}\n\n${piece}` : piece;
    }
    flush();
  }
  return result;
}

/** Paragraphs, with any paragraph longer than maxChars split into sentences / hard slices. */
function splitIntoPieces(text: string, maxChars: number): string[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return paragraphs.flatMap((p) => {
    if (p.length <= maxChars) return [p];
    const sentences = p.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [p];
    const out: string[] = [];
    let buf = "";
    for (const s of sentences) {
      if ((buf + s).length <= maxChars) {
        buf += s;
        continue;
      }
      if (buf) out.push(buf.trim());
      if (s.length <= maxChars) {
        buf = s;
      } else {
        for (let i = 0; i < s.length; i += maxChars) out.push(s.slice(i, i + maxChars).trim());
        buf = "";
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  });
}

/** Last `n` characters, starting at a word boundary. */
function tail(text: string, n: number): string {
  if (n <= 0 || !text) return "";
  if (text.length <= n) return text;
  const slice = text.slice(-n);
  const firstSpace = slice.indexOf(" ");
  return (firstSpace >= 0 ? slice.slice(firstSpace + 1) : slice).trim();
}
