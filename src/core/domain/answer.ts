export interface Citation {
  /** The [n] marker used in the answer text. */
  marker: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  heading?: string;
  page?: number;
  /** Short verbatim quote from the chunk that supports the claim. */
  quote: string;
  similarity: number;
}

export interface Answer {
  question: string;
  answer: string;
  /** false when the notes do not contain the answer. */
  answerable: boolean;
  /** true only if every citation points at a chunk that was actually retrieved. */
  grounded: boolean;
  citations: Citation[];
  retrievedChunks: number;
}
