import type { MediaType, ParsedSection } from "../src/core/domain/document.js";
import type { DocumentParser } from "../src/core/ports/outbound.js";

export class PlainParser implements DocumentParser {
  constructor(readonly mediaType: MediaType = "text/markdown") {}
  async parse(bytes: Uint8Array): Promise<ParsedSection[]> {
    return [{ text: new TextDecoder().decode(bytes) }];
  }
}

export const bytes = (s: string) => new TextEncoder().encode(s);
