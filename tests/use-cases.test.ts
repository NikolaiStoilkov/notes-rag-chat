import { describe, expect, it, vi } from "vitest";
import { HashingEmbedder } from "../src/adapters/outbound/hashing-embedder.js";
import { InMemoryKnowledgeStore } from "../src/adapters/outbound/in-memory-knowledge-store.js";
import { AskQuestionUseCase, NOT_IN_NOTES } from "../src/core/application/ask-question.js";
import { IngestDocumentUseCase } from "../src/core/application/ingest-document.js";
import { ManageDocumentsUseCase } from "../src/core/application/manage-documents.js";
import { DocumentNotFoundError, UnsupportedDocumentError } from "../src/core/domain/errors.js";
import type { AnswerGenerator } from "../src/core/ports/outbound.js";
import { bytes, PlainParser } from "./helpers.js";

function setup(generator?: AnswerGenerator) {
  const embedder = new HashingEmbedder();
  const store = new InMemoryKnowledgeStore();
  const ingest = new IngestDocumentUseCase([new PlainParser()], embedder, store);
  const gen: AnswerGenerator = generator ?? {
    generate: vi.fn(async () => ({
      answerable: true,
      answer: "The office wifi password is rotated monthly [1].",
      citations: [{ marker: 1, quote: "rotated monthly" }],
    })),
  };
  const ask = new AskQuestionUseCase(embedder, store, gen, { topK: 3, minSimilarity: 0.1 });
  return { ingest, ask, store, gen, manage: new ManageDocumentsUseCase(store) };
}

describe("IngestDocumentUseCase", () => {
  it("chunks, embeds and stores a document", async () => {
    const { ingest, store } = setup();
    const { document, created } = await ingest.execute({ filename: "notes.md", bytes: bytes("Some notes.") });
    expect(created).toBe(true);
    expect(document.chunkCount).toBe(1);
    expect(await store.listDocuments()).toHaveLength(1);
  });

  it("is idempotent for identical content", async () => {
    const { ingest, store } = setup();
    await ingest.execute({ filename: "a.md", bytes: bytes("Same") });
    const second = await ingest.execute({ filename: "b.md", bytes: bytes("Same") });
    expect(second.created).toBe(false);
    expect(await store.listDocuments()).toHaveLength(1);
  });

  it("rejects unsupported extensions", async () => {
    const { ingest } = setup();
    await expect(ingest.execute({ filename: "x.docx", bytes: bytes("hi") })).rejects.toBeInstanceOf(
      UnsupportedDocumentError,
    );
  });
});

describe("AskQuestionUseCase", () => {
  it("returns an answer with citations mapped back to source chunks", async () => {
    const { ingest, ask, gen } = setup();
    await ingest.execute({ filename: "it.md", bytes: bytes("The office wifi password is rotated monthly by IT.") });

    const answer = await ask.execute({ question: "How often is the wifi password rotated?" });

    expect(answer.answerable).toBe(true);
    expect(answer.grounded).toBe(true);
    expect(answer.citations[0]).toMatchObject({ marker: 1, documentName: "it.md", quote: "rotated monthly" });
    const [, sources] = vi.mocked(gen.generate).mock.calls[0]!;
    expect(sources[0]).toMatchObject({ marker: 1, label: "it.md" });
  });

  it("does not call the model when nothing relevant is retrieved", async () => {
    const { ask, gen } = setup();
    const answer = await ask.execute({ question: "What is the capital of Peru?" });
    expect(answer).toMatchObject({ answerable: false, answer: NOT_IN_NOTES, retrievedChunks: 0 });
    expect(gen.generate).not.toHaveBeenCalled();
  });

  it("drops hallucinated citation markers and flags the answer as ungrounded", async () => {
    const { ingest, ask } = setup({
      generate: async () => ({
        answerable: true,
        answer: "It is rotated monthly [1][7].",
        citations: [
          { marker: 1, quote: "rotated monthly" },
          { marker: 7, quote: "made up" },
        ],
      }),
    });
    await ingest.execute({ filename: "it.md", bytes: bytes("The wifi password is rotated monthly.") });
    const answer = await ask.execute({ question: "wifi password rotated?" });
    expect(answer.citations.map((c) => c.marker)).toEqual([1]);
    expect(answer.grounded).toBe(false);
  });
});

describe("ManageDocumentsUseCase", () => {
  it("deletes documents and their chunks", async () => {
    const { ingest, manage, store } = setup();
    const { document } = await ingest.execute({ filename: "a.md", bytes: bytes("Delete me") });
    await manage.delete(document.id);
    expect(await store.search((await new HashingEmbedder().embed(["Delete me"]))[0]!, 5)).toEqual([]);
    await expect(manage.delete(document.id)).rejects.toBeInstanceOf(DocumentNotFoundError);
  });
});
