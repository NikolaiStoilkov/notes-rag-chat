import type { Answer, Citation } from "../domain/answer.js";
import type { RetrievedChunk } from "../domain/document.js";
import { InvalidInputError } from "../domain/errors.js";
import type { AskQuestion } from "../ports/inbound.js";
import type { AnswerGenerator, Embedder, KnowledgeStore, SourceExcerpt } from "../ports/outbound.js";

export interface RetrievalOptions {
  topK: number;
  /** Chunks below this cosine similarity are treated as irrelevant. */
  minSimilarity: number;
}

export const DEFAULT_RETRIEVAL: RetrievalOptions = { topK: 6, minSimilarity: 0.25 };
const MAX_QUESTION_CHARS = 2000;

export const NOT_IN_NOTES = "I couldn't find anything about that in your notes.";

export class AskQuestionUseCase implements AskQuestion {
  constructor(
    private readonly embedder: Embedder,
    private readonly store: KnowledgeStore,
    private readonly generator: AnswerGenerator,
    private readonly options: RetrievalOptions = DEFAULT_RETRIEVAL,
  ) {}

  async execute({ question, topK }: { question: string; topK?: number }): Promise<Answer> {
    const q = question?.trim() ?? "";
    if (!q) throw new InvalidInputError("Ask a question.");
    if (q.length > MAX_QUESTION_CHARS) throw new InvalidInputError(`Questions are limited to ${MAX_QUESTION_CHARS} characters.`);
    const k = Math.min(Math.max(topK ?? this.options.topK, 1), 20);

    // 1. Retrieve
    const [queryVector] = await this.embedder.embed([q]);
    const hits = (await this.store.search(queryVector!, k)).filter((h) => h.similarity >= this.options.minSimilarity);

    // 2. Short-circuit: nothing relevant → don't let the model guess.
    if (hits.length === 0) {
      return { question: q, answer: NOT_IN_NOTES, answerable: false, grounded: true, citations: [], retrievedChunks: 0 };
    }

    // 3. Generate with numbered sources
    const sources: SourceExcerpt[] = hits.map((h, i) => ({ marker: i + 1, label: labelOf(h), text: h.chunk.text }));
    const generated = await this.generator.generate(q, sources);

    // 4. Ground: keep only citations that point at a retrieved source.
    const byMarker = new Map(hits.map((h, i) => [i + 1, h]));
    const seen = new Set<number>();
    const citations: Citation[] = [];
    let invalid = 0;
    for (const c of generated.citations) {
      const hit = byMarker.get(c.marker);
      if (!hit) {
        invalid++;
        continue;
      }
      if (seen.has(c.marker)) continue;
      seen.add(c.marker);
      citations.push({
        marker: c.marker,
        chunkId: hit.chunk.id,
        documentId: hit.document.id,
        documentName: hit.document.name,
        heading: hit.chunk.heading,
        page: hit.chunk.page,
        quote: c.quote,
        similarity: round(hit.similarity),
      });
    }
    citations.sort((a, b) => a.marker - b.marker);

    const grounded = generated.answerable ? citations.length > 0 && invalid === 0 : invalid === 0;
    return {
      question: q,
      answer: generated.answerable ? generated.answer : generated.answer || NOT_IN_NOTES,
      answerable: generated.answerable,
      grounded,
      citations,
      retrievedChunks: hits.length,
    };
  }
}

function labelOf(hit: RetrievedChunk): string {
  const parts = [hit.document.name];
  if (hit.chunk.heading) parts.push(`§ ${hit.chunk.heading}`);
  if (hit.chunk.page) parts.push(`p. ${hit.chunk.page}`);
  return parts.join(" — ");
}

const round = (n: number) => Math.round(n * 1000) / 1000;
