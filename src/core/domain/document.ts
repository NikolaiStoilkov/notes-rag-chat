export type MediaType = "text/markdown" | "application/pdf" | "text/plain";

export interface SourceDocument {
  id: string;
  name: string;
  mediaType: MediaType;
  /** sha256 of the raw bytes — re-uploading identical content is a no-op. */
  contentHash: string;
  chunkCount: number;
  createdAt: string;
}

/** A logical piece of a document produced by a parser (a Markdown section or a PDF page). */
export interface ParsedSection {
  text: string;
  heading?: string;
  page?: number;
}

export interface Chunk {
  id: string;
  documentId: string;
  ordinal: number;
  text: string;
  heading?: string;
  page?: number;
}

export interface RetrievedChunk {
  chunk: Chunk;
  document: Pick<SourceDocument, "id" | "name">;
  /** Cosine similarity in [−1, 1]; higher is closer. */
  similarity: number;
}
