import { readFile, stat, readdir } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { AskQuestion, IngestDocument } from "../../../core/ports/inbound.js";

const SUPPORTED = new Set([".md", ".markdown", ".txt", ".pdf"]);

async function expand(path: string): Promise<string[]> {
  const s = await stat(path);
  if (!s.isDirectory()) return [path];
  const entries = await readdir(path, { recursive: true });
  return entries.map((e) => join(path, e)).filter((p) => SUPPORTED.has(extname(p).toLowerCase()));
}

/** Driving adapter: command line. */
export async function runCli(argv: string[], deps: { ingest: IngestDocument; ask: AskQuestion }) {
  const [command, ...args] = argv;

  if (command === "ingest") {
    if (args.length === 0) throw new Error("usage: npm run ingest -- <file-or-dir>...");
    for (const path of (await Promise.all(args.map(expand))).flat()) {
      const { document, created } = await deps.ingest.execute({ filename: basename(path), bytes: await readFile(path) });
      console.log(`${created ? "indexed" : "skipped (unchanged)"}  ${document.name}  (${document.chunkCount} chunks)`);
    }
    return;
  }

  if (command === "ask") {
    const question = args.join(" ");
    const answer = await deps.ask.execute({ question });
    console.log(`\n${answer.answer}\n`);
    for (const c of answer.citations) {
      const where = [c.documentName, c.heading && `§ ${c.heading}`, c.page && `p. ${c.page}`].filter(Boolean).join(" — ");
      console.log(`  [${c.marker}] ${where}\n      “${c.quote}”`);
    }
    if (!answer.grounded) console.log("\n  ⚠ Some citations could not be matched to retrieved sources.");
    return;
  }

  throw new Error(`Unknown command "${command}". Use "ingest" or "ask".`);
}
