import type { AnswerGenerator, GeneratedAnswer, SourceExcerpt } from "../../core/ports/outbound.js";

const STOP_WORDS = new Set(
  "a an and are as at be by can do does for from how i in is it of on or should that the this to was we what when where which who why will with you your".split(" "),
);

const terms = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1 && !STOP_WORDS.has(t));

/**
 * Offline AnswerGenerator (ANSWER_GENERATOR=extractive). No LLM: it picks the
 * sentences from the retrieved sources that share the most terms with the
 * question and returns them verbatim, cited as [n]. Useful for demos without
 * API credits and as a retrieval-only baseline.
 */
export class ExtractiveAnswerGenerator implements AnswerGenerator {
  constructor(private readonly maxSentences = 2) {}

  async generate(question: string, sources: SourceExcerpt[]): Promise<GeneratedAnswer> {
    const wanted = new Set(terms(question));
    const scored = sources.flatMap((source) =>
      (source.text.replace(/\s+/g, " ").match(/[^.!?]+[.!?]?/g) ?? [])
        .map((s) => s.trim())
        .filter((s) => s.length > 15)
        .map((sentence) => ({
          source,
          sentence,
          score: terms(sentence).filter((t) => wanted.has(t)).length,
        })),
    );

    const best = scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score || a.source.marker - b.source.marker)
      .slice(0, this.maxSentences);

    if (best.length === 0) {
      return { answerable: false, answer: "The retrieved notes don't contain a sentence that answers this.", citations: [] };
    }

    return {
      answerable: true,
      answer: best.map((b) => `${b.sentence} [${b.source.marker}]`).join(" "),
      citations: best.map((b) => ({ marker: b.source.marker, quote: b.sentence })),
    };
  }
}
