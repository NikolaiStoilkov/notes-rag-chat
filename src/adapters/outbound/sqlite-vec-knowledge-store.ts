import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as sqliteVec from "sqlite-vec";
import type { Chunk, MediaType, RetrievedChunk, SourceDocument } from "../../core/domain/document.js";
import type { KnowledgeStore } from "../../core/ports/outbound.js";

/**
 * SQLite + sqlite-vec: relational tables for documents/chunks and a `vec0`
 * virtual table (cosine distance) for KNN search — one file, no server.
 */
export class SqliteVecKnowledgeStore implements KnowledgeStore {
  private readonly db: DatabaseSync;

  constructor(path: string, private readonly dimensions: number) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path, { allowExtension: true });
    this.db.loadExtension(sqliteVec.getLoadablePath());
    this.migrate();
  }

  private migrate() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        media_type TEXT NOT NULL,
        content_hash TEXT NOT NULL UNIQUE,
        chunk_count INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chunks (
        rowid INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        ordinal INTEGER NOT NULL,
        text TEXT NOT NULL,
        heading TEXT,
        page INTEGER
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS chunk_vectors USING vec0(
        chunk_rowid INTEGER PRIMARY KEY,
        embedding float[${this.dimensions}] distance_metric=cosine
      );
    `);
  }

  async saveDocument(document: SourceDocument, chunks: Chunk[], embeddings: Float32Array[]) {
    const insertDoc = this.db.prepare(
      "INSERT INTO documents (id, name, media_type, content_hash, chunk_count, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertChunk = this.db.prepare(
      "INSERT INTO chunks (id, document_id, ordinal, text, heading, page) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertVec = this.db.prepare("INSERT INTO chunk_vectors (chunk_rowid, embedding) VALUES (?, ?)");

    this.db.exec("BEGIN");
    try {
      insertDoc.run(document.id, document.name, document.mediaType, document.contentHash, document.chunkCount, document.createdAt);
      chunks.forEach((c, i) => {
        const { lastInsertRowid } = insertChunk.run(c.id, c.documentId, c.ordinal, c.text, c.heading ?? null, c.page ?? null);
        insertVec.run(BigInt(lastInsertRowid), toBlob(embeddings[i]!));
      });
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async findDocumentByHash(contentHash: string) {
    const row = this.db.prepare("SELECT * FROM documents WHERE content_hash = ?").get(contentHash);
    return row ? toDocument(row) : null;
  }

  async listDocuments() {
    return this.db.prepare("SELECT * FROM documents ORDER BY created_at DESC").all().map(toDocument);
  }

  async deleteDocument(id: string) {
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare("DELETE FROM chunk_vectors WHERE chunk_rowid IN (SELECT rowid FROM chunks WHERE document_id = ?)")
        .run(id);
      const { changes } = this.db.prepare("DELETE FROM documents WHERE id = ?").run(id);
      this.db.exec("COMMIT");
      return Number(changes) > 0;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async search(embedding: Float32Array, topK: number): Promise<RetrievedChunk[]> {
    const rows = this.db
      .prepare(
        `WITH knn AS (
           SELECT chunk_rowid, distance FROM chunk_vectors
           WHERE embedding MATCH ? AND k = ?
         )
         SELECT c.id, c.document_id, c.ordinal, c.text, c.heading, c.page, d.name AS document_name, knn.distance
         FROM knn
         JOIN chunks c ON c.rowid = knn.chunk_rowid
         JOIN documents d ON d.id = c.document_id
         ORDER BY knn.distance`,
      )
      .all(toBlob(embedding), topK) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      chunk: {
        id: r.id as string,
        documentId: r.document_id as string,
        ordinal: Number(r.ordinal),
        text: r.text as string,
        heading: (r.heading as string | null) ?? undefined,
        page: r.page == null ? undefined : Number(r.page),
      },
      document: { id: r.document_id as string, name: r.document_name as string },
      similarity: 1 - Number(r.distance),
    }));
  }

  close() {
    this.db.close();
  }
}

const toBlob = (v: Float32Array) => new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

function toDocument(row: Record<string, unknown>): SourceDocument {
  return {
    id: row.id as string,
    name: row.name as string,
    mediaType: row.media_type as MediaType,
    contentHash: row.content_hash as string,
    chunkCount: Number(row.chunk_count),
    createdAt: row.created_at as string,
  };
}
