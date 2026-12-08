import type { Chunk, RetrievedChunk, SourceDocument } from "../../core/domain/document.js";
import type { KnowledgeStore } from "../../core/ports/outbound.js";

/** Brute-force cosine search over vectors in memory. For tests and tiny demos. */
export class InMemoryKnowledgeStore implements KnowledgeStore {
  private documents = new Map<string, SourceDocument>();
  private rows: Array<{ chunk: Chunk; vector: Float32Array }> = [];

  async saveDocument(document: SourceDocument, chunks: Chunk[], embeddings: Float32Array[]) {
    this.documents.set(document.id, document);
    chunks.forEach((chunk, i) => this.rows.push({ chunk, vector: embeddings[i]! }));
  }

  async findDocumentByHash(hash: string) {
    return [...this.documents.values()].find((d) => d.contentHash === hash) ?? null;
  }

  async listDocuments() {
    return [...this.documents.values()];
  }

  async deleteDocument(id: string) {
    this.rows = this.rows.filter((r) => r.chunk.documentId !== id);
    return this.documents.delete(id);
  }

  async search(embedding: Float32Array, topK: number): Promise<RetrievedChunk[]> {
    return this.rows
      .map(({ chunk, vector }) => ({
        chunk,
        document: { id: chunk.documentId, name: this.documents.get(chunk.documentId)!.name },
        similarity: dot(embedding, vector),
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }
}

const dot = (a: Float32Array, b: Float32Array) => a.reduce((s, x, i) => s + x * b[i]!, 0);
