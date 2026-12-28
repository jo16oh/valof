import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";

import { Result as R } from "@praha/byethrow";
import { ErrorFactory } from "@praha/error-factory";
import * as ts from "typescript-5";

import { Val, type Private } from "#valof";

import { pipe } from "../../../../src/shared/pipe/index.ts";
import { output, writeJson } from "../../../shared/repository.ts";
import type { Tsc } from "../../../shared/typescript-lines.ts";

/** A `tsconfig.json` TypeScript cannot read, such as a missing one. */
export class UnreadableConfigError extends ErrorFactory({
  name: "UnreadableConfigError",
  message: ({ diagnostic }) => diagnostic,
  fields: ErrorFactory.fields<{ diagnostic: string }>(),
}) {}

/** An export that is neither a value nor a type, such as a namespace that holds only types. */
export class UncomparableExportError extends ErrorFactory({
  name: "UncomparableExportError",
  message: ({ file, exported }) => `${file}: cannot compare ${exported}`,
  fields: ErrorFactory.fields<{ file: string; exported: string }>(),
}) {}

/**
 * A type whose parameters have constraints. The comparison declares the parameters without them,
 * which a constrained parameter rejects.
 */
export class ConstrainedExportError extends ErrorFactory({
  name: "ConstrainedExportError",
  message: ({ file, exported }) =>
    `${file}: cannot compare ${exported}, whose type parameters have constraints`,
  fields: ErrorFactory.fields<{ file: string; exported: string }>(),
}) {}

export type SourceExportsError =
  | UnreadableConfigError
  | UncomparableExportError
  | ConstrainedExportError;

/** A program comparing each export of some modules with the type their declarations give it. */
export type RoundTrip = Val<
  "RoundTrip",
  {
    project: string;
    exports: ExportNames;
  }
>;
export const RoundTrip = Val.companion<RoundTrip>()
  .option<Private<"seal">>()
  .implAssoc(({ seal }) => ({
    /**
     * Writes the program to `project`, for the declarations of `exports` emitted to `dts` at the
     * same paths as the modules. The program's `tsconfig.json` extends the one in their directory.
     *
     * `Equal` distinguishes `any` from every other type, so an export fails where TypeScript
     * truncated a type in its declaration to `/*elided*\/ any`, and where the declaration no longer
     * exports it. A type alias or an interface the module declares compares equal to the one its
     * declaration declares again. An enum, a `unique symbol`, or a class with a private member does
     * not.
     *
     * A value compares with its declaration in a copy whose type aliases refer to the module's own.
     * The two types then share their type arguments, which `Equal` would otherwise expand and
     * compare in full. Each alias still compares with the one its declaration declares.
     */
    write: async (exports: SourceExports, dts: string, project: string): Promise<RoundTrip> => {
      const imports: string[] = [];
      const links: Promise<void>[] = [];
      const comparisons: Comparison[] = [];

      for (const [index, { file, symbols }] of exports.modules.entries()) {
        const path = relative(exports.directory, file);
        const module = path.replace(/\.ts$/, ".js");
        const linked = path.replace(/\.ts$/, ".linked");
        imports.push(
          `import type * as S${index} from "${relative(project, join(exports.directory, module))}";`,
          `import type * as D${index} from "${relative(project, join(dts, module))}";`,
          `import type * as L${index} from "${relative(project, join(dts, `${linked}.js`))}";`,
        );
        links.push(
          link(
            join(dts, path.replace(/\.ts$/, ".d.ts")),
            join(dts, `${linked}.ts`),
            join(exports.directory, module),
          ),
        );
        for (const { name, value, parameters } of symbols) {
          if (value) {
            comparisons.push(Comparison.value(path, index, name));
          }
          if (parameters !== undefined) {
            comparisons.push(Comparison.type(path, index, name, parameters));
          }
        }
      }

      const head = [
        "type Equal<X, Y> =",
        "  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;",
        "type Expect<T extends true> = T;",
        ...imports,
      ];
      const lines = comparisons.map(Comparison.line);

      await Promise.all(links);
      await mkdir(project, { recursive: true });
      await writeFile(join(project, "index.ts"), `${[...head, ...lines].join("\n")}\n`);
      await writeJson(join(project, "tsconfig.json"), {
        extends: relative(project, join(exports.directory, "tsconfig.json")),
        files: ["index.ts"],
      });

      return seal({
        project,
        exports: ExportNames.fromEntries(
          comparisons.map(({ name }, i) => [String(head.length + i + 1), name]),
        ),
      });
    },
  }))
  .impl(() => ({
    /**
     * The exports whose declaration changes their type. Throws on an error outside the
     * comparisons, such as a declaration that does not parse.
     */
    differs: async ({ project, exports }, tsc: Tsc): Promise<string[]> => {
      try {
        await tsc(["-p", project]);
        return [];
      } catch (error) {
        const lines = [...output(error).matchAll(/round-trip\/[^/]+\/index\.ts\((\d+),\d+\)/g)].map(
          ([, line]) => exports[line!],
        );
        if (lines.length === 0 || lines.includes(undefined)) throw error;
        return [...new Set(lines as string[])];
      }
    },
  }))
  .build();

/** The exports of some modules under one directory. */
export type SourceExports = Val<"SourceExports", { directory: string; modules: ModuleExports[] }>;
export const SourceExports = Val.companion<SourceExports>()
  .option<Private<"seal">>()
  .implAssoc(({ seal }) => ({
    /**
     * Reads the exports of `files`, modules under `directory`. Every TypeScript line returns the
     * same exports, and the 5.x one has the compiler API.
     */
    read: (
      directory: string,
      files: readonly string[],
    ): R.Result<SourceExports, SourceExportsError> => {
      const diagnostics: ts.Diagnostic[] = [];
      const config = ts.getParsedCommandLineOfConfigFile(
        join(directory, "tsconfig.json"),
        undefined,
        {
          ...ts.sys,
          onUnRecoverableConfigFileDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
        },
      );
      if (config === undefined) {
        const diagnostic = diagnostics
          .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"))
          .join("\n");
        return R.fail(new UnreadableConfigError({ diagnostic }));
      }

      const program = ts.createProgram(files, config.options);
      const checker = program.getTypeChecker();

      return pipe(
        R.sequence(files.map((file) => ModuleExports.read(program, checker, file))),
        R.map((modules) => seal({ directory, modules })),
      );
    },
  }))
  .build();

/**
 * One export of module `S${index}`, compared with its declaration, under `name`, such as
 * `fixture-builders.ts: traitImpl`. `D${index}` holds the declarations as emitted, and `L${index}`
 * the copy {@link link} writes.
 */
type Comparison = Val<"Comparison", { name: string; source: string; declaration: string }>;
const Comparison = Val.companion<Comparison>()
  .implAssoc(({ seal }) => ({
    /** The type of a value the module at `path` exports. */
    value: (path: string, index: number, name: string): Comparison =>
      seal({
        name: `${path}: ${name}`,
        source: `typeof S${index}.${name}`,
        declaration: `typeof L${index}.${name}`,
      }),
    /** A type the module at `path` exports, which takes `parameters` type parameters. */
    type: (path: string, index: number, name: string, parameters: number): Comparison => {
      // A generic type compares as a function of its parameters, which `Equal` relates for every
      // argument at once.
      const list = Array.from({ length: parameters }, (_, i) => `T${i}`).join(", ");
      const type = (module: string): string =>
        parameters === 0 ? `${module}.${name}` : `<${list}>() => ${module}.${name}<${list}>`;
      return seal({
        name: `${path}: type ${name}`,
        source: type(`S${index}`),
        declaration: type(`D${index}`),
      });
    },
  }))
  .impl(() => ({
    /** The program's line for the comparison at `index`, which fails where the two differ. */
    line: ({ source, declaration }, index: number): string =>
      `export type _${index} = Expect<Equal<${source}, ${declaration}>>;`,
  }))
  .build();

type ModuleExports = Val<"ModuleExports", { file: string; symbols: Export[] }>;
const ModuleExports = Val.companion<ModuleExports>()
  .implAssoc(({ seal }) => ({
    // The checker resolves `export *` and `export { … }` too.
    read: (
      program: ts.Program,
      checker: ts.TypeChecker,
      file: string,
    ): R.Result<ModuleExports, SourceExportsError> => {
      const module = checker.getSymbolAtLocation(program.getSourceFile(file)!);
      const exported = module === undefined ? [] : checker.getExportsOfModule(module);
      return pipe(
        R.sequence(exported.map((symbol) => Export.read(checker, file, symbol))),
        R.map((symbols) => seal({ file, symbols })),
      );
    },
  }))
  .build();

/** Each export's name, such as `fixture-builders.ts: traitImpl`, keyed by the line that compares it. */
type ExportNames = Val.Record<"ExportNames", { [line: string]: string }>;
const ExportNames = Val.Record.companion<ExportNames>().build();

type Export = Val<
  "Export",
  {
    name: string;
    value: boolean;
    /** How many type parameters it takes, where the name is a type too. */
    parameters: number | undefined;
  }
>;
const Export = Val.companion<Export>()
  .implAssoc(({ seal }) => ({
    read: (
      checker: ts.TypeChecker,
      file: string,
      exported: ts.Symbol,
    ): R.Result<Export, SourceExportsError> => {
      const symbol =
        exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      const value = (symbol.flags & ts.SymbolFlags.Value) !== 0;
      const type = (symbol.flags & ts.SymbolFlags.Type) !== 0;
      if (!value && !type)
        return R.fail(new UncomparableExportError({ file, exported: exported.name }));

      // Each declaration of a merged type lists the parameters again.
      const declared = (symbol.declarations ?? [])
        .filter(
          (declaration) =>
            ts.isTypeAliasDeclaration(declaration) ||
            ts.isInterfaceDeclaration(declaration) ||
            ts.isClassDeclaration(declaration),
        )
        .map((declaration) => declaration.typeParameters ?? []);
      if (declared.flat().some((parameter) => parameter.constraint !== undefined)) {
        return R.fail(new ConstrainedExportError({ file, exported: exported.name }));
      }
      const parameters = Math.max(0, ...declared.map((list) => list.length));

      return R.succeed(
        seal({ name: exported.name, value, parameters: type ? parameters : undefined }),
      );
    },
  }))
  .build();

/**
 * Copies the declaration file `emitted` to `linked`, with each type alias it exports pointing at the
 * one the module at `source` exports.
 *
 * `linked` ends in `.ts`, not `.d.ts`. Under `skipLibCheck`, a reference that does not resolve in a
 * `.d.ts` raises no error and compares equal to every type.
 */
async function link(emitted: string, linked: string, source: string): Promise<void> {
  const text = await readFile(emitted, "utf8");
  const module = relative(dirname(linked), source);
  const aliases = ts
    .createSourceFile(emitted, text, ts.ScriptTarget.Latest)
    .statements.filter(ts.isTypeAliasDeclaration)
    .filter(({ modifiers }) => modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword));

  // From the last one, so the positions of those before it stay valid.
  const copy = aliases.reduceRight((rest, { name, typeParameters = [], type }) => {
    const list = typeParameters.map((parameter) => parameter.name.text).join(", ");
    const target = `import("${module}").${name.text}${list && `<${list}>`}`;
    return `${rest.slice(0, type.pos)} ${target}${rest.slice(type.end)}`;
  }, text);

  await writeFile(linked, copy);
}
