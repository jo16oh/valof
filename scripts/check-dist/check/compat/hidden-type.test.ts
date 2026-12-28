import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as ts from "typescript-5";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";

import { ROOT } from "../../../shared/repository.ts";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "valof-hidden-type-test-"));
});

afterEach(() => rm(directory, { recursive: true, force: true }));

// The round trip cannot compare such an export, because its declaration contains `any`.
test("the payload of a recursive enum that its module does not export can be declared", async () => {
  const library = JSON.stringify(join(ROOT, "src/lib/index.ts"));
  await writeFile(
    join(directory, "expr.ts"),
    `import type { Enum, Rec } from ${library};
type Expr = Enum<"Expr", { Num: { n: number }; Neg: { of: Rec<Expr> } }>;
export declare const expr: Expr;
`,
  );
  const file = join(directory, "raw.ts");
  await writeFile(
    file,
    `import { Val } from ${library};
import { expr } from "./expr.ts";
export const raw = Val.unwrap(expr);
`,
  );

  const program = ts.createProgram([file], {
    allowImportingTsExtensions: true,
    declaration: true,
    emitDeclarationOnly: true,
    exactOptionalPropertyTypes: true,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ESNext,
    types: [],
  });
  const source = program.getSourceFile(file);
  const diagnostics = [
    ...program.getSemanticDiagnostics(source),
    ...program.getDeclarationDiagnostics(source),
  ];

  expect(diagnostics.map(({ messageText }) => messageText)).toEqual([]);
});
