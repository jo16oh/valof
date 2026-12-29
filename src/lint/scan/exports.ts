import { FilePath } from "../shared/files.ts";
import type { SymbolRef } from "./bindings.ts";
import type { Scan } from "./index.ts";

/**
 * What each module of a run exports, by name or through `export *`. It holds the names it has
 * already looked for through stars, because a large barrel is slow to search.
 */
export class Exports {
  readonly #modules: ReadonlyMap<string, Scan>;
  /** The key of a name looked for through stars -> the key of what it stands for. */
  readonly #identified = new Map<string, string>();

  constructor(scans: readonly Scan[]) {
    this.#modules = new Map(scans.map((scan) => [FilePath.key(scan.file), scan]));
  }

  /**
   * The key of the symbol `ref` stands for, past every local export and re-export chain. Where the
   * stars of a module lead to no declaration of the name, or to more than one, it is the key of the
   * export itself, which no declaration has.
   */
  identify(ref: SymbolRef): string {
    const key = this.#pastNames(ref.key);
    const [module] = split(key);
    if (!this.#modules.get(module)?.exportStars.length) return key;

    let identified = this.#identified.get(key);
    if (identified === undefined) {
      const found = new Set<string>();
      this.#search(key, found, new Map());
      const [only] = found;
      identified = found.size === 1 && only !== undefined ? only : key;
      this.#identified.set(key, identified);
    }

    return identified;
  }

  /** The key at the end of the exports by name that start at `start`. */
  #pastNames(start: string): string {
    const seen = new Set<string>();
    let key = start;
    while (!seen.has(key)) {
      seen.add(key);
      key = this.#exposed(...split(key))?.key ?? key;
    }

    return key;
  }

  /** The symbol a module exports by name. */
  #exposed(module: string, name: string): SymbolRef | undefined {
    const refs = this.#modules.get(module)?.exportedRefs;
    return refs && Object.hasOwn(refs, name) ? refs[name] : undefined;
  }

  /**
   * Adds to `found` the key of each symbol that the stars of a module lead to, for the name in
   * `key`. Returns whether they lead to any. `searched` holds the answer for each key, and `false`
   * for one whose search is not finished, because a cycle leads to nothing new.
   */
  #search(key: string, found: Set<string>, searched: Map<string, boolean>): boolean {
    const known = searched.get(key);
    if (known !== undefined) return known;
    searched.set(key, false);

    const [module, name] = split(key);
    // `export *` leaves out `default`.
    const stars = name === "default" ? [] : (this.#modules.get(module)?.exportStars ?? []);
    let leads = false;
    for (const star of stars) {
      const exposed = this.#exposed(star, name);
      if (!exposed) {
        // Most stars lead to a module without stars, which needs no search and no key.
        if (this.#modules.get(star)?.exportStars.length) {
          leads = this.#search(`${star}\0${name}`, found, searched) || leads;
        }
        continue;
      }

      leads = true;
      const end = this.#pastNames(exposed.key);
      // An export by name exists even where its declaration is outside the run.
      if (!this.#search(end, found, searched)) {
        found.add(end);
      }
    }
    searched.set(key, leads);

    return leads;
  }
}

/** The module and the name in the key of a {@link SymbolRef}. */
function split(key: string): [module: string, name: string] {
  const end = key.lastIndexOf("\0");
  return [key.slice(0, end), key.slice(end + 1)];
}
