import { ClaudeAnswerGenerator } from "../adapters/outbound/claude-answer-generator.js";
import { ExtractiveAnswerGenerator } from "../adapters/outbound/extractive-answer-generator.js";
import { HashingEmbedder } from "../adapters/outbound/hashing-embedder.js";
import { MarkdownParser, PdfParser, PlainTextParser } from "../adapters/outbound/parsers.js";
import { SqliteVecKnowledgeStore } from "../adapters/outbound/sqlite-vec-knowledge-store.js";
import { TransformersEmbedder } from "../adapters/outbound/transformers-embedder.js";
import { AskQuestionUseCase } from "../core/application/ask-question.js";
import { IngestDocumentUseCase } from "../core/application/ingest-document.js";
import { ManageDocumentsUseCase } from "../core/application/manage-documents.js";
import type { AnswerGenerator, Embedder } from "../core/ports/outbound.js";

/** Composition root: picks adapters from the environment and wires them into use cases. */
export function createContainer(env = process.env) {
  const embedder: Embedder =
    env.EMBEDDER === "hashing" ? new HashingEmbedder() : new TransformersEmbedder(env.EMBEDDING_MODEL || undefined);
  const store = new SqliteVecKnowledgeStore(env.DB_PATH ?? "./data/notes.db", embedder.dimensions);
  const generator: AnswerGenerator =
    env.ANSWER_GENERATOR === "extractive"
      ? new ExtractiveAnswerGenerator()
      : new ClaudeAnswerGenerator(env.CLAUDE_MODEL || undefined);

  return {
    ingest: new IngestDocumentUseCase([new MarkdownParser(), new PlainTextParser(), new PdfParser()], embedder, store),
    ask: new AskQuestionUseCase(embedder, store, generator, {
      topK: Number(env.TOP_K ?? 6),
      minSimilarity: Number(env.MIN_SIMILARITY ?? 0.25),
    }),
    documents: new ManageDocumentsUseCase(store),
  };
}
