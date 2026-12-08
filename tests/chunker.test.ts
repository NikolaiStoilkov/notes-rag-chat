import { describe, expect, it } from "vitest";
import { chunkSections } from "../src/core/domain/chunker.js";

describe("chunkSections", () => {
  it("keeps small sections as a single chunk with their metadata", () => {
    const chunks = chunkSections([{ text: "Hello world.", heading: "Intro", page: 2 }]);
    expect(chunks).toEqual([{ text: "Hello world.", heading: "Intro", page: 2 }]);
  });

  it("never merges text from two sections", () => {
    const chunks = chunkSections([
      { text: "A".repeat(10), heading: "One" },
      { text: "B".repeat(10), heading: "Two" },
    ]);
    expect(chunks.map((c) => c.heading)).toEqual(["One", "Two"]);
  });

  it("packs paragraphs up to maxChars and respects the limit", () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) => `Paragraph ${i} ` + "word ".repeat(20));
    const chunks = chunkSections([{ text: paragraphs.join("\n\n") }], { maxChars: 300, overlapChars: 50 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(300);
  });

  it("adds overlap from the previous chunk", () => {
    const text = ["alpha ".repeat(30), "beta ".repeat(30), "gamma ".repeat(30)].join("\n\n");
    const chunks = chunkSections([{ text }], { maxChars: 260, overlapChars: 60 });
    expect(chunks[1]!.text.startsWith("alpha")).toBe(true);
  });

  it("splits a giant paragraph without sentence breaks", () => {
    const chunks = chunkSections([{ text: "x".repeat(2500) }], { maxChars: 1000, overlapChars: 0 });
    expect(chunks.map((c) => c.text.length)).toEqual([1000, 1000, 500]);
  });
});
