import type { FilePath } from "../shared/files.ts";
import { Parser } from "./parser.ts";

/**
 * Each file's syntax tree, kept for as long as its text stays the same, since parsing takes most of
 * a run.
 */
export class ParseCache {
  #trees = new Map<string, { source: string; parsed: Parsed }>();

  /** The file's tree, parsed again only once its text changes. */
  tree(parser: Parser, file: FilePath, source: string): Parsed {
    const found = this.#trees.get(file);
    if (found?.source === source) return found.parsed;

    const parsed = parser.exec(file, source);
    this.#trees.set(file, { source, parsed });
    return parsed;
  }

  /** Forgets every file but `files`. */
  keep(files: readonly string[]): void {
    const kept = new Set(files);
    for (const file of this.#trees.keys()) {
      if (!kept.has(file)) {
        this.#trees.delete(file);
      }
    }
  }
}

type Parsed = ReturnType<Parser["exec"]>;
