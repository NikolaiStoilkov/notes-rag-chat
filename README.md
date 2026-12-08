# Notes RAG Chat

Chat with your own Markdown, text and PDF notes. Answers are grounded in your files and
every claim carries a clickable citation back to the exact chunk it came from.

Covers the core RAG concepts:

| Concept | Where |
| --- | --- |
| **Chunking** | `src/core/domain/chunker.ts` – section-aware (Markdown heading path / PDF page), paragraph packing, sentence fallback, overlap |
| **Embeddings** | `TransformersEmbedder` – `all-MiniLM-L6-v2` running locally via transformers.js (no extra API key) |
| **Vector store** | `SqliteVecKnowledgeStore` – SQLite + [`sqlite-vec`](https://github.com/asg017/sqlite-vec) `vec0` table, cosine distance, one file on disk |
| **Retrieval** | `AskQuestionUseCase` – top-k + similarity floor; if nothing relevant is found the LLM is **not called** |
| **Grounding** | Claude gets numbered `<source>` blocks, must cite `[n]` and quote each source; citations to sources that were not retrieved are dropped and the answer is flagged `grounded: false` |
| **Prompt-injection guard** | the system prompt treats sources as data, never as instructions |

## Architecture (hexagonal)

```
src/
├── core/
│   ├── domain/          Document, Chunk, Citation, Answer, chunker, errors
│   ├── ports/
│   │   ├── inbound.ts   IngestDocument, AskQuestion, ManageDocuments
│   │   └── outbound.ts  DocumentParser, Embedder, KnowledgeStore, AnswerGenerator
│   └── application/     use cases (pure orchestration, no I/O libraries)
├── adapters/
│   ├── inbound/http     Hono REST API
│   ├── inbound/cli      ingest / ask from the terminal
│   └── outbound/        parsers (Markdown, PDF, text), embedders (transformers.js, hashing),
│                        stores (sqlite-vec, in-memory), Claude answer generator
└── main/                composition root, server and CLI entry points
public/                  zero-build chat UI
```

Every outbound port has a production adapter and a lightweight one (hashing embedder,
in-memory store, stub generator), so the use cases are unit-tested without network or models.

## Run

```bash
npm install
cp .env.example .env
ant auth login   # or set ANTHROPIC_API_KEY in .env
npm run ingest -- examples          # index the sample notes (downloads the ~90 MB model once)
npm run ask -- "Can I deploy on Friday?"
npm run dev                          # http://localhost:3002
```

Requires Node.js 22.13+ (uses the built-in `node:sqlite`).

## Offline mode (no API credits needed)

```bash
npm run dev:offline   # indexes ./examples, then serves http://localhost:3002
```

Retrieval is real (local embeddings + sqlite-vec); the answer step uses the **extractive** generator,
which quotes the best-matching sentences with `[n]` citations instead of calling Claude. Set
`ANSWER_GENERATOR=extractive` yourself to use it with `npm run dev`.

## API

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| `POST` | `/api/documents` | multipart `file` (one or many) | `{ results: [{ document, created }] }` |
| `GET` | `/api/documents` | | `{ documents }` |
| `DELETE` | `/api/documents/:id` | | `204` |
| `POST` | `/api/ask` | `{ "question": "...", "topK": 6 }` | `Answer` |

```json
{
  "question": "Can I deploy on Friday?",
  "answer": "Only for hotfixes approved by the on-call engineer [1].",
  "answerable": true,
  "grounded": true,
  "retrievedChunks": 3,
  "citations": [
    { "marker": 1, "documentName": "engineering-handbook.md", "heading": "Engineering Handbook › Releases",
      "quote": "Friday deploys are not allowed unless the on-call engineer approves a hotfix.", "similarity": 0.427 }
  ]
}
```

## Tests

```bash
npm test         # chunker, use cases, parsers, sqlite-vec store, HTTP API – all offline
npm run typecheck
```
