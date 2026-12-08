import { extractText, getDocumentProxy } from "unpdf";
import type { ParsedSection } from "../../core/domain/document.js";
import type { DocumentParser } from "../../core/ports/outbound.js";

const decode = (bytes: Uint8Array) => new TextDecoder("utf-8").decode(bytes);

/** Splits Markdown on headings so each chunk can be cited as "file § Heading". */
export class MarkdownParser implements DocumentParser {
  readonly mediaType = "text/markdown" as const;

  async parse(bytes: Uint8Array): Promise<ParsedSection[]> {
    const text = decode(bytes).replace(/\r\n/g, "\n");
    const withoutFrontMatter = text.replace(/^---\n[\s\S]*?\n---\n/, "");
    const sections: ParsedSection[] = [];
    const trail: string[] = []; // heading path, e.g. ["Setup", "Database"]
    let buffer: string[] = [];
    let inFence = false;

    const flush = () => {
      const body = buffer.join("\n").trim();
      if (body) sections.push({ text: body, heading: trail.filter(Boolean).join(" › ") || undefined });
      buffer = [];
    };

    for (const line of withoutFrontMatter.split("\n")) {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      const match = !inFence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (match) {
        flush();
        const level = match[1]!.length;
        trail.length = level - 1;
        trail[level - 1] = match[2]!;
        continue;
      }
      buffer.push(line);
    }
    flush();
    return sections;
  }
}

export class PlainTextParser implements DocumentParser {
  readonly mediaType = "text/plain" as const;
  async parse(bytes: Uint8Array): Promise<ParsedSection[]> {
    return [{ text: decode(bytes) }];
  }
}

/** One section per page so citations can point at a page number. */
export class PdfParser implements DocumentParser {
  readonly mediaType = "application/pdf" as const;

  async parse(bytes: Uint8Array): Promise<ParsedSection[]> {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: false });
    return text
      .map((pageText, i) => ({ text: pageText.replace(/[ \t]+\n/g, "\n").trim(), page: i + 1 }))
      .filter((s) => s.text.length > 0);
  }
}
