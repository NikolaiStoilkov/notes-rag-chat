import { describe, expect, it } from "vitest";
import { createApiRoutes } from "../src/adapters/inbound/http/app.js";
import { HashingEmbedder } from "../src/adapters/outbound/hashing-embedder.js";
import { InMemoryKnowledgeStore } from "../src/adapters/outbound/in-memory-knowledge-store.js";
import { MarkdownParser } from "../src/adapters/outbound/parsers.js";
import { AskQuestionUseCase } from "../src/core/application/ask-question.js";
import { IngestDocumentUseCase } from "../src/core/application/ingest-document.js";
import { ManageDocumentsUseCase } from "../src/core/application/manage-documents.js";

function app() {
  const embedder = new HashingEmbedder();
  const store = new InMemoryKnowledgeStore();
  return createApiRoutes({
    ingest: new IngestDocumentUseCase([new MarkdownParser()], embedder, store),
    ask: new AskQuestionUseCase(embedder, store, {
      generate: async () => ({ answerable: true, answer: "Deploys happen on Fridays [1].", citations: [{ marker: 1, quote: "on Fridays" }] }),
    }, { topK: 3, minSimilarity: 0.1 }),
    documents: new ManageDocumentsUseCase(store),
  });
}

describe("HTTP API", () => {
  it("uploads a file, lists it and answers with citations", async () => {
    const api = app();
    const form = new FormData();
    form.append("file", new File(["# Release\nWe deploy on Fridays."], "process.md"));
    const upload = await api.request("/documents", { method: "POST", body: form });
    expect(upload.status).toBe(201);

    const list = await (await api.request("/documents")).json();
    expect(list.documents[0].name).toBe("process.md");

    const res = await api.request("/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question: "When do we deploy?" }),
    });
    const answer = await res.json();
    expect(answer.citations[0]).toMatchObject({ marker: 1, documentName: "process.md", heading: "Release" });
  });

  it("maps domain errors to HTTP status codes", async () => {
    const api = app();
    const empty = await api.request("/ask", { method: "POST", body: JSON.stringify({ question: " " }) });
    expect(empty.status).toBe(400);
    const missing = await api.request("/documents/nope", { method: "DELETE" });
    expect(missing.status).toBe(404);
  });
});
