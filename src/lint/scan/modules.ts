import { realpathSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";

import { FilePath } from "../shared/files.ts";
import type { Resolver } from "./resolver.ts";

/** What a TypeScript file is called where an import names its output. */
const SOURCES: Readonly<Partial<Record<string, readonly string[]>>> = {
  ".js": [".ts", ".tsx"],
  ".mjs": [".mts"],
  ".cjs": [".cts"],
};

/** What a specifier without an extension can end with, in the order TypeScript tries them. */
const ENDINGS: readonly string[] = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  "/index.ts",
  "/index.tsx",
  "/index.mts",
  "/index.cts",
];

/**
 * The files of one run, which its imports resolve against. A relative import is looked up among
 * them first, without reading the disk, so an unsaved buffer resolves. The {@link Resolver} finds
 * what is left, where there is one.
 */
export class Modules {
  readonly #known: ReadonlySet<string>;
  readonly #resolver: Resolver | undefined;
  /** Each path the resolver found that the run does not spell, and how the run spells it. */
  readonly #spelled = new Map<string, string | undefined>();

  constructor(files: readonly FilePath[], resolver?: Resolver) {
    this.#known = new Set(files.map((file) => FilePath.key(file)));
    this.#resolver = resolver;
  }

  /**
   * The module `source` names from `file`: the {@link FilePath.key} of a file in the run, or a key
   * no file in the run has. `valof` always has the key `package:valof`.
   */
  resolve(file: FilePath, source: string): string {
    // A rule that looks for an export of Valof looks for this key, so `paths` or a workspace link to
    // Valof's source must not change it.
    if (source === "valof") return "package:valof";
    if (!source.startsWith(".")) return this.#onDisk(file, source) ?? `package:${source}`;

    const base = resolve(dirname(file), source);

    return (
      candidates(base).find((path) => this.#known.has(path)) ?? this.#onDisk(file, source) ?? base
    );
  }

  /** The file in the run that the resolver finds for `source`. */
  #onDisk(file: FilePath, source: string): string | undefined {
    const path = this.#resolver?.resolve(FilePath.key(file), source);
    if (path === undefined || this.#known.has(path)) return path;

    if (!this.#spelled.has(path)) {
      this.#spelled.set(path, spelling(this.#known, path));
    }

    return this.#spelled.get(path);
  }
}

/** The files a relative import can name, in the order TypeScript tries them. */
function candidates(base: string): string[] {
  const extension = extname(base);
  const endings = extension
    ? (SOURCES[extension] ?? []).map((source) => base.slice(0, -extension.length) + source)
    : ENDINGS.map((ending) => `${base}${ending}`);

  return [base, ...endings];
}

/**
 * The path among `known` that leads to the real path `real` through a symlink. A symlink that gives
 * the file another name is not followed, because reading the real path of every file is slow.
 */
function spelling(known: ReadonlySet<string>, real: string): string | undefined {
  const name = basename(real);
  for (const path of known) {
    if (basename(path) === name && realPath(path) === real) return path;
  }

  return undefined;
}

/** The path with every symlink followed, or `undefined` for a buffer that disk does not hold. */
function realPath(path: string): string | undefined {
  try {
    return realpathSync.native(path);
  } catch {
    return undefined;
  }
}
