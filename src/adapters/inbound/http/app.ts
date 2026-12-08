import { Hono, type Context } from "hono";
import {
  AnswerGenerationError,
  DocumentNotFoundError,
  DomainError,
  InvalidInputError,
  UnsupportedDocumentError,
} from "../../../core/domain/errors.js";
import type { AskQuestion, IngestDocument, ManageDocuments } from "../../../core/ports/inbound.js";

export interface HttpDeps {
  ingest: IngestDocument;
  ask: AskQuestion;
  documents: ManageDocuments;
}

/** Driving adapter: REST API over the inbound ports. */
export function createApiRoutes({ ingest, ask, documents }: HttpDeps) {
  const api = new Hono();

  api.get("/documents", async (c) => c.json({ documents: await documents.list() }));

  api.post("/documents", async (c) => {
    const body = await c.req.parseBody({ all: true });
    const files = ([] as unknown[]).concat(body.file ?? body["file[]"] ?? []).filter((f): f is File => f instanceof File);
    if (files.length === 0) throw new InvalidInputError('Upload one or more files in the "file" field.');

    const results = [];
    for (const file of files) {
      results.push(await ingest.execute({ filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }));
    }
    return c.json({ results }, 201);
  });

  api.delete("/documents/:id", async (c) => {
    await documents.delete(c.req.param("id"));
    return c.body(null, 204);
  });

  api.post("/ask", async (c) => {
    const body = (await c.req.json().catch(() => {
      throw new InvalidInputError("Body must be JSON.");
    })) as { question?: unknown; topK?: number } | null;
    return c.json(await ask.execute({ question: String(body?.question ?? ""), topK: body?.topK }));
  });

  api.onError((error, c) => toErrorResponse(error, c));
  return api;
}

function toErrorResponse(error: Error, c: Context) {
  if (error instanceof DomainError) {
    const status =
      error instanceof InvalidInputError || error instanceof UnsupportedDocumentError
        ? 400
        : error instanceof DocumentNotFoundError
          ? 404
          : 502;
    const retryable = error instanceof AnswerGenerationError ? error.retryable : false;
    return c.json({ error: { code: error.code, message: error.message, retryable } }, status);
  }
  console.error(error);
  return c.json({ error: { code: "INTERNAL", message: "Internal error", retryable: true } }, 500);
}
