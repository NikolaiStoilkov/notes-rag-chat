import { describe, expect, it } from "vitest";
import { HashingEmbedder } from "../src/adapters/outbound/hashing-embedder.js";
import { MarkdownParser } from "../src/adapters/outbound/parsers.js";
import { SqliteVecKnowledgeStore } from "../src/adapters/outbound/sqlite-vec-knowledge-store.js";
import { bytes } from "./helpers.js";

describe("MarkdownParser", () => {
  it("splits on headings and keeps the heading path", async () => {
    const md = "---\ntitle: x\n---\nIntro\n# Setup\nInstall it.\n## Database\nUse SQLite.\n```\n# not a heading\n```\n";
    const sections = await new MarkdownParser().parse(bytes(md));
    expect(sections.map((s) => s.heading)).toEqual([undefined, "Setup", "Setup › Database"]);
    expect(sections[2]!.text).toContain("# not a heading");
  });
});

describe("SqliteVecKnowledgeStore", () => {
  it("stores chunks and returns nearest neighbours with cosine similarity", async () => {
    const embedder = new HashingEmbedder(64);
    const store = new SqliteVecKnowledgeStore(":memory:", 64);
    const texts = ["cats purr and sleep", "rust borrow checker", "postgres vacuum"];
    const doc = { id: "d1", name: "n.md", mediaType: "text/markdown" as const, contentHash: "h", chunkCount: 3, createdAt: "now" };
    const chunks = texts.map((text, i) => ({ id: `c${i}`, documentId: "d1", ordinal: i, text }));
    await store.saveDocument(doc, chunks, await embedder.embed(texts));

    const [q] = await embedder.embed(["the borrow checker in rust"]);
    const hits = await store.search(q!, 2);
    expect(hits[0]!.chunk.id).toBe("c1");
    expect(hits[0]!.similarity).toBeGreaterThan(hits[1]!.similarity);
    expect(await store.findDocumentByHash("h")).toMatchObject({ id: "d1" });

    expect(await store.deleteDocument("d1")).toBe(true);
    expect(await store.search(q!, 2)).toEqual([]);
    store.close();
  });
});
