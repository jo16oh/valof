import { realpathSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

import { FilePath } from "../shared/files.ts";
import type { Resolver } from "./resolver.ts";

/**
 * The files of one run, which its imports resolve against. The {@link Resolver} looks on disk, so an
 * import of a file that was never saved is followed only where it is relative and has the
 * extension, as `./user.ts`.
 */
export class Modules {
  readonly #known: ReadonlySet<string>;
  readonly #resolver: Resolver;
  /** The {@link spellings} of each file name looked for, read once because they read the disk. */
  readonly #spelled = new Map<string, ReadonlyMap<string, string>>();

  constructor(files: readonly FilePath[], resolver: Resolver) {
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

    // Two directories may each have an import of `./user` that leads to no file in the run, so the key
    // of a relative import includes its directory.
    return (
      this.#inRun(file, source) ??
      (source.startsWith(".") ? resolve(dirname(file), source) : `package:${source}`)
    );
  }

  /** The file in the run that the resolver finds for `source`. */
  #inRun(file: FilePath, source: string): string | undefined {
    const path = this.#resolver.resolve(FilePath.key(file), source);
    if (path === undefined || this.#known.has(path)) return path;

    const name = basename(path);
    const spelled = this.#spelled.get(name) ?? spellings(this.#known, name);
    this.#spelled.set(name, spelled);

    return spelled.get(path);
  }
}

/**
 * The files among `known` called `name`: the real path of each -> its path in the run. A symlink that
 * gives a file another name is not found, because reading the real path of every file is slow.
 */
function spellings(known: ReadonlySet<string>, name: string): ReadonlyMap<string, string> {
  const spelled = new Map<string, string>();
  for (const path of known) {
    const real = basename(path) === name ? realPath(path) : undefined;
    if (real !== undefined && !spelled.has(real)) {
      spelled.set(real, path);
    }
  }

  return spelled;
}

/** The path with every symlink followed, or `undefined` for a buffer that disk does not hold. */
function realPath(path: string): string | undefined {
  try {
    return realpathSync.native(path);
  } catch {
    return undefined;
  }
}
