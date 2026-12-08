import type { Answer } from "../domain/answer.js";
import type { SourceDocument } from "../domain/document.js";

export interface IngestDocumentCommand {
  filename: string;
  bytes: Uint8Array;
}

export interface IngestDocumentResult {
  document: SourceDocument;
  /** false when identical content was already indexed. */
  created: boolean;
}

export interface IngestDocument {
  execute(command: IngestDocumentCommand): Promise<IngestDocumentResult>;
}

export interface AskQuestion {
  execute(command: { question: string; topK?: number }): Promise<Answer>;
}

export interface ManageDocuments {
  list(): Promise<SourceDocument[]>;
  delete(id: string): Promise<void>;
}
