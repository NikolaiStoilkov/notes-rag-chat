import type { Chunk, MediaType, ParsedSection, RetrievedChunk, SourceDocument } from "../domain/document.js";

/** Turns raw file bytes into logical sections. One adapter per format. */
export interface DocumentParser {
  readonly mediaType: MediaType;
  parse(bytes: Uint8Array, filename: string): Promise<ParsedSection[]>;
}

/** Text → dense vector. Vectors must be L2-normalized. */
export interface Embedder {
  readonly dimensions: number;
  embed(texts: string[]): Promise<Float32Array[]>;
}

/** Persistence for documents, chunks and their vectors, plus nearest-neighbour search. */
export interface KnowledgeStore {
  saveDocument(document: SourceDocument, chunks: Chunk[], embeddings: Float32Array[]): Promise<void>;
  findDocumentByHash(contentHash: string): Promise<SourceDocument | null>;
  listDocuments(): Promise<SourceDocument[]>;
  deleteDocument(id: string): Promise<boolean>;
  search(embedding: Float32Array, topK: number): Promise<RetrievedChunk[]>;
}

/** A numbered excerpt the generator may cite as [n]. */
export interface SourceExcerpt {
  marker: number;
  label: string;
  text: string;
}

export interface GeneratedAnswer {
  answerable: boolean;
  answer: string;
  citations: Array<{ marker: number; quote: string }>;
}

/** Writes an answer grounded in the given excerpts. */
export interface AnswerGenerator {
  generate(question: string, sources: SourceExcerpt[]): Promise<GeneratedAnswer>;
}
