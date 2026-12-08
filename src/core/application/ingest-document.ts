import { createHash, randomUUID } from "node:crypto";
import { chunkSections, DEFAULT_CHUNKING, type ChunkingOptions } from "../domain/chunker.js";
import type { Chunk, MediaType, SourceDocument } from "../domain/document.js";
import { InvalidInputError, UnsupportedDocumentError } from "../domain/errors.js";
import type { IngestDocument, IngestDocumentCommand, IngestDocumentResult } from "../ports/inbound.js";
import type { DocumentParser, Embedder, KnowledgeStore } from "../ports/outbound.js";

const EXTENSIONS: Record<string, MediaType> = {
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
  ".pdf": "application/pdf",
};

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const EMBED_BATCH = 32;

export class IngestDocumentUseCase implements IngestDocument {
  constructor(
    private readonly parsers: DocumentParser[],
    private readonly embedder: Embedder,
    private readonly store: KnowledgeStore,
    private readonly chunking: ChunkingOptions = DEFAULT_CHUNKING,
  ) {}

  async execute({ filename, bytes }: IngestDocumentCommand): Promise<IngestDocumentResult> {
    if (!filename.trim()) throw new InvalidInputError("A filename is required.");
    if (bytes.byteLength === 0) throw new InvalidInputError("The file is empty.");
    if (bytes.byteLength > MAX_FILE_BYTES) throw new InvalidInputError("Files must be 20 MB or smaller.");

    const mediaType = mediaTypeOf(filename);
    const parser = this.parsers.find((p) => p.mediaType === mediaType);
    if (!parser) throw new UnsupportedDocumentError(`No parser registered for ${mediaType}.`);

    const contentHash = createHash("sha256").update(bytes).digest("hex");
    const existing = await this.store.findDocumentByHash(contentHash);
    if (existing) return { document: existing, created: false };

    const sections = await parser.parse(bytes, filename);
    const drafts = chunkSections(sections, this.chunking);
    if (drafts.length === 0) throw new InvalidInputError(`No extractable text found in ${filename}.`);

    const documentId = randomUUID();
    const chunks: Chunk[] = drafts.map((d, ordinal) => ({ id: randomUUID(), documentId, ordinal, ...d }));

    const embeddings: Float32Array[] = [];
    for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
      // Embed heading + text so section titles contribute to retrieval.
      const batch = chunks.slice(i, i + EMBED_BATCH).map((c) => (c.heading ? `${c.heading}\n${c.text}` : c.text));
      embeddings.push(...(await this.embedder.embed(batch)));
    }

    const document: SourceDocument = {
      id: documentId,
      name: filename,
      mediaType,
      contentHash,
      chunkCount: chunks.length,
      createdAt: new Date().toISOString(),
    };
    await this.store.saveDocument(document, chunks, embeddings);
    return { document, created: true };
  }
}

function mediaTypeOf(filename: string): MediaType {
  const dot = filename.lastIndexOf(".");
  const ext = dot >= 0 ? filename.slice(dot).toLowerCase() : "";
  const type = EXTENSIONS[ext];
  if (!type) throw new UnsupportedDocumentError(`Unsupported file type "${ext || filename}". Use .md, .txt or .pdf.`);
  return type;
}
