import { createHash } from "node:crypto";
import type { Embedder } from "../../core/ports/outbound.js";

/**
 * Dependency-free bag-of-words embedder (feature hashing + L2 normalization).
 * Much weaker than a neural model, but deterministic and instant — used in tests
 * and as an offline fallback (EMBEDDER=hashing).
 */
export class HashingEmbedder implements Embedder {
  constructor(readonly dimensions = 384) {}

  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((text) => {
      const v = new Float32Array(this.dimensions);
      for (const token of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
        const h = createHash("md5").update(token).digest();
        const idx = h.readUInt32LE(0) % this.dimensions;
        v[idx]! += h[4]! & 1 ? 1 : -1;
      }
      const norm = Math.hypot(...v) || 1;
      for (let i = 0; i < v.length; i++) v[i]! /= norm;
      return v;
    });
  }
}
