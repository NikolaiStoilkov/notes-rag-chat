import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import type { Embedder } from "../../core/ports/outbound.js";

/**
 * Local sentence-embedding model via transformers.js (ONNX on CPU).
 * No API key, no network after the first model download (cached on disk).
 */
export class TransformersEmbedder implements Embedder {
  private extractor?: Promise<FeatureExtractionPipeline>;

  constructor(
    private readonly model = "Xenova/all-MiniLM-L6-v2",
    readonly dimensions = 384,
  ) {}

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    this.extractor ??= pipeline("feature-extraction", this.model, { dtype: "fp32" });
    const extractor = await this.extractor;
    const output = await extractor(texts, { pooling: "mean", normalize: true });
    const [rows, dims] = output.dims as [number, number];
    if (dims !== this.dimensions) {
      throw new Error(`Embedding model returned ${dims} dimensions, expected ${this.dimensions}.`);
    }
    const data = output.data as Float32Array;
    return Array.from({ length: rows }, (_, i) => data.slice(i * dims, (i + 1) * dims));
  }
}
