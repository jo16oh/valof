import { spawnSync } from "node:child_process";
import { globSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Result as R } from "@praha/byethrow";

import * as Rules from "../rules/index.ts";
import { KINDS, RULES, type Finding, type Kind } from "../rules/index.ts";
import { run } from "../run/index.ts";
import { Options as LintOptions } from "../shared/options.ts";

export { RULES };

/** The kind of the rule that a companion creates. Throws when the registry has no such rule. */
function registered(companion: { create: (settings: never) => { kind: Kind } }): Kind {
  // An opt-in rule's create takes its settings, and none of them changes the kind.
  const { kind } = companion.create({} as never);
  if (!KINDS.includes(kind)) throw new Error(`no rule reports ${kind}`);
  return kind;
}

// A test uses these constants instead of the kind's string, so renaming a kind is one edit and
// changes no test.
export const AliasedDraft = registered(Rules.AliasedDraft);
export const HiddenSharedStateInImpl = registered(Rules.HiddenSharedStateInImpl);
export const DataTypeOutsideValof = registered(Rules.DataTypeOutsideValof);
export const HiddenOptional = registered(Rules.HiddenOptional);
export const DetachedVariant = registered(Rules.DetachedVariant);
export const UnnecessaryAlias = registered(Rules.UnnecessaryAlias);
export const BrandMismatch = registered(Rules.BrandMismatch);
export const BypassedCompanion = registered(Rules.BypassedCompanion);
export const CompanionMismatch = registered(Rules.CompanionMismatch);
export const DuplicateBrand = registered(Rules.DuplicateBrand);
export const VagueDisable = registered(Rules.VagueDisable);
export const SplitCompanion = registered(Rules.SplitCompanion);
export const InferredValOf = registered(Rules.InferredValOf);
export const InternalImport = registered(Rules.InternalImport);
export const UnusedDisable = registered(Rules.UnusedDisable);
export const UnusedMember = registered(Rules.UnusedMember);
export const ReadonlyPayload = registered(Rules.ReadonlyPayload);

/**
 * A finding as a test expects it: the kind of the rule that reported it, and the location.
 *
 * `rule` holds the kind, not the `Dyn` in `RULES`. A `Dyn` has no keys of its own, so `toEqual`
 * finds any two of them equal. The location keeps the fixture-relative path so an expectation still
 * says which file it came from. The message comes from `messages` in {@link fixtures}, for the tests
 * whose subject is the wording.
 */
export type Reported = { rule: Kind; at: string };

/** The package root, which is where the command runs. */
export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** One run in process, as the command makes it. Throws when oxc-parser is not installed. */
export async function lint(
  files: readonly string[],
  options: LintOptions = LintOptions.create(),
): Promise<Finding[]> {
  return R.unwrap(await run(files, options));
}

type Options = {
  skip?: readonly Kind[];
  overlay?: Map<string, string>;
  enable?: NonNullable<Parameters<typeof LintOptions.create>[0]>["enable"];
};

/**
 * The fixture tree beside one test file: `fixtures/` for `index.test.ts`, `fixtures/<name>/` for
 * any other. A fixture is one file or a directory of them, and findings come back with paths
 * relative to `fixtures/`. Lints in process, so a run starts no `node`. {@link cli} covers the
 * command.
 */
export function fixtures(url: string): {
  all: () => string[];
  files: (fixture: string) => string[];
  lint: (fixture: string, options?: Options) => Promise<Reported[]>;
  /** The same run, as what each finding said. For a message that is the test's subject. */
  messages: (fixture: string, options?: Options) => Promise<string[]>;
} {
  const name = /([^/]+)\.test\.ts$/.exec(url)?.[1];
  const directory = fileURLToPath(
    new URL(name === undefined || name === "index" ? "fixtures/" : `fixtures/${name}/`, url),
  );
  const files = (fixture: string): string[] =>
    globSync([`${directory}${fixture}.ts`, `${directory}${fixture}/**/*.ts`]);

  const found = async (fixture: string, { skip = [], overlay, enable }: Options = {}) =>
    lint(
      files(fixture),
      LintOptions.create({
        overlay: overlay ?? [],
        skip,
        ...(enable ? { enable } : {}),
      }),
    );

  return {
    all: () => globSync(`${directory}**/*.ts`),
    files,
    lint: async (fixture, options) =>
      (await found(fixture, options)).map(({ file, at: { line, column }, kind }) => ({
        rule: kind,
        at: `${file.replace(directory, "")}:${line}:${column}`,
      })),
    messages: async (fixture, options) =>
      (await found(fixture, options)).map(({ message }) => message),
  };
}

type Run = { status: number; stdout: string; stderr: string };

function spawn(
  node: string[],
  args: string[],
  script = `${ROOT}src/lint/main.ts`,
  cwd = ROOT,
  env: NodeJS.ProcessEnv = process.env,
): Run {
  const result = spawnSync(process.execPath, [...node, script, ...args], {
    cwd,
    encoding: "utf8",
    env,
  });
  if (result.error) throw result.error;
  return { status: result.status ?? -1, stdout: result.stdout, stderr: result.stderr.trim() };
}

/** The command, for what only the command does. */
export function cli(...args: string[]): Run {
  return spawn([], args);
}

/** The same, run from another directory. */
export function cliIn(cwd: string, ...args: string[]): Run {
  return spawn([], args, undefined, cwd);
}

/**
 * The same, keeping its scans on disk. Every other run here keeps none, so no test reads what
 * another left behind.
 */
export function cliKeepingIn(cwd: string, ...args: string[]): Run {
  return spawn([], args, undefined, cwd, keeping());
}

/** The environment without `VALOF_LINT_CACHE`, so the linter keeps its scans on disk. */
export function keeping(): NodeJS.ProcessEnv {
  const { VALOF_LINT_CACHE: _, ...env } = process.env;
  return env;
}

/** The same, with a parser that fails to load for another reason. */
export function cliWithBrokenParser(...args: string[]): Run {
  return spawn(["--import", fileURLToPath(new URL("broken-oxc-parser.ts", import.meta.url))], args);
}

/** The same, with the parser out of reach, as it is before anyone installs it. */
export function cliWithoutParser(...args: string[]): Run {
  return spawn(["--import", fileURLToPath(new URL("no-oxc-parser.ts", import.meta.url))], args);
}

/** What `import("oxc-resolver")` finds: no package, one that fails to load, or one too old. */
export type Resolver = "no" | "broken" | "old";

/** The command run from another directory, with oxc-resolver as `resolver` says. */
export function cliWithResolver(resolver: Resolver, cwd: string, ...args: string[]): Run {
  const hook = fileURLToPath(new URL(`${resolver}-oxc-resolver.ts`, import.meta.url));
  return spawn(["--import", hook], args, undefined, cwd);
}

/** The same, with TypeScript out of reach. */
export function cliWithoutTypeScript(...args: string[]): Run {
  return spawn(["--import", fileURLToPath(new URL("no-typescript.ts", import.meta.url))], args);
}

/**
 * Runs a module's default export with the parser out of reach, and prints what it threw. `broken`
 * makes the parser fail to load for another reason than a missing install.
 */
export function withoutParser(module: string, broken = false): Run {
  return spawn(
    [
      "--import",
      fileURLToPath(new URL(broken ? "broken-oxc-parser.ts" : "no-oxc-parser.ts", import.meta.url)),
    ],
    [module],
    fileURLToPath(new URL("no-parser/run.ts", import.meta.url)),
  );
}
