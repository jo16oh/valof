import { dirname, join } from "node:path";

import { Result as R } from "@praha/byethrow";

import { Parser } from "../parse/parser.ts";
import { Configs, FilePath } from "../shared/files.ts";
import { PeersError } from "../shared/peers.ts";

/** The files, by name, that decide how the files under their directory resolve an import. */
const CONFIG_NAMES: readonly string[] = ["tsconfig.json", "jsconfig.json", "package.json"];

/**
 * oxc-resolver, which follows an import through a tsconfig's `paths`, a `package.json` and
 * `node_modules`, as TypeScript does. It keeps every answer, failures and configuration files
 * included, so each run loads one of its own. Only {@link Resolver.load} makes one.
 */
export class Resolver {
  readonly #oxc: import("oxc-resolver").ResolverFactory;

  private constructor(oxc: import("oxc-resolver").ResolverFactory) {
    this.#oxc = oxc;
  }

  /**
   * A resolver with nothing cached. A version before 11.25 is a failure, because it does not read a
   * tsconfig here. Another package can have installed it.
   */
  static async load(): R.ResultAsync<Resolver, PeersError> {
    try {
      const { ResolverFactory } = await import("oxc-resolver");
      if (!("findTsconfigSync" in ResolverFactory.prototype)) return await refuse("old");

      return R.succeed(
        new Resolver(
          new ResolverFactory({
            // Each file's own tsconfig, as an editor finds it.
            tsconfig: "auto",
            // An import and a `require` may name different files. A project's own source is under
            // either.
            conditionNames: ["types", "import", "require", "node"],
          }),
        ),
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND") throw error;
      return refuse("missing");
    }
  }

  /** The real path of the file `source` names from `file`, an absolute path. */
  resolve(file: string, source: string): string | undefined {
    // The lookup for declarations is TypeScript's: `./user.js` finds `user.ts`, and a package's
    // `types` come before its `main`.
    return this.#oxc.resolveDtsSync(file, source).path;
  }

  /**
   * The files that decide how the imports of `files` resolve: each file's tsconfig, what it extends,
   * and every place above the file where a tsconfig or a `package.json` is or could be added.
   */
  configs(files: readonly FilePath[]): Configs {
    const found = new Set<string>();
    const seen = new Set<string>();
    for (const file of files.map((path) => FilePath.key(path))) {
      for (const path of this.#tsconfigs(file)) {
        found.add(path);
      }
      for (let dir = dirname(file); !seen.has(dir); dir = dirname(dir)) {
        seen.add(dir);
        for (const name of CONFIG_NAMES) {
          found.add(join(dir, name));
        }
      }
    }

    return Configs.seal([...found].map((path) => FilePath.seal(path)));
  }

  /** The tsconfig of `file` and those it extends. */
  #tsconfigs(file: string): string[] {
    try {
      return this.#oxc.findTsconfigSync(file)?.tsconfigFilePaths ?? [];
    } catch {
      // One that does not parse. It is at a place `configs` lists by name.
      return [];
    }
  }
}

/**
 * The failure for an oxc-resolver that is missing or old. Names oxc-parser too where that is
 * missing, so the user installs both at once. A run with the resolver does not load the parser here.
 */
async function refuse(resolver: "missing" | "old"): R.ResultAsync<never, PeersError> {
  const parser = R.isFailure(await Parser.load()) ? (["oxc-parser"] as const) : [];
  const old = resolver === "old";

  return R.fail(new PeersError({ missing: old ? parser : [...parser, "oxc-resolver"], old }));
}
