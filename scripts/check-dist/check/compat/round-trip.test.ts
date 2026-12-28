import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Result as R } from "@praha/byethrow";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";

import { tsc } from "../../../shared/typescript-lines.ts";
import { RoundTrip, SourceExports } from "./round-trip.ts";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "valof-round-trip-test-"));
});

afterEach(() => rm(directory, { recursive: true, force: true }));

test("reads each export, and how many type parameters a type takes", async () => {
  const file = await module("export const a = 1;\nexport type B<T> = T[];\n");
  const result = SourceExports.read(directory, [file]);
  expect(R.isSuccess(result) && result.value.modules[0]!.symbols).toEqual([
    { name: "a", value: true },
    { name: "B", value: false, parameters: 1 },
  ]);
});

test.each([
  [
    "a namespace that holds only types",
    "export namespace N {\n  export type T = 1;\n}\n",
    "cannot compare N",
  ],
  [
    "a type whose parameters have constraints",
    "export type C<T extends string> = T;\n",
    "cannot compare C, whose type parameters have constraints",
  ],
])("fails on %s, which the round trip cannot compare", async (_, source, message) => {
  const file = await module(source);
  const result = SourceExports.read(directory, [file]);
  expect(R.isFailure(result) && result.error.message).toBe(`${file}: ${message}`);
});

test("fails on a directory with no `tsconfig.json`", () => {
  const result = SourceExports.read(directory, []);
  expect(R.isFailure(result) && result.error.message).toContain("tsconfig.json");
});

test("names each export whose comparison fails once, and rethrows an error elsewhere", async () => {
  const file = await module("export const a = 1;\nexport const b = 2;\n");
  const read = SourceExports.read(directory, [file]);
  if (R.isFailure(read)) throw read.error;
  await emitted("export declare const a = 1;\nexport declare const b = 2;\n");
  const project = join(directory, "round-trip", "p");
  const trip = await RoundTrip.write(read.value, join(directory, "dts"), project);
  const lines = (await readFile(join(project, "index.ts"), "utf8")).split("\n");
  const failing = (stdout: string) => async () => {
    throw Object.assign(new Error("tsc failed"), { stdout });
  };
  const at = (line: number) => `round-trip/p/index.ts(${line},1): error TS2344\n`;

  const b = lines.findIndex((line) => line.includes("S0.b")) + 1;
  await expect(RoundTrip.differs(trip, failing(at(b) + at(b)))).resolves.toEqual(["module.ts: b"]);
  await expect(RoundTrip.differs(trip, failing(at(1)))).rejects.toThrow("tsc failed");
  await expect(
    RoundTrip.differs(trip, failing("error TS5083: Cannot read file 'tsconfig.json'.\n")),
  ).rejects.toThrow("tsc failed");
});

test.each([
  ["nothing where the declaration keeps every type", {}, []],
  // `value` has the type `Of<1, 2>` too, and compares as if the alias were unchanged.
  [
    "a changed type alias, and not the values of that type",
    { of: "{ a: any; b: U }" },
    ["type Of"],
  ],
  ["a value whose type became `any`", { value: "any" }, ["value"]],
  ["a value whose type argument changed", { value: "Of<1, 3>" }, ["value"]],
  ["a value of a changed alias the module does not export", { hidden: "{ c: any }" }, ["own"]],
])("on the compiler, names %s", async (_, change, changed) => {
  const { of, value, hidden } = {
    of: "{ a: T; b: U }",
    value: "Of<1, 2>",
    hidden: "{ c: 1 }",
    ...change,
  };
  const file = await module(`
    export type Of<T, U> = { a: T; b: U };
    export type Other = { d: 1 };
    type Hidden = { c: 1 };
    export const value: Of<1, 2> = { a: 1, b: 2 };
    export const own: Hidden = { c: 1 };
  `);
  const read = SourceExports.read(directory, [file]);
  if (R.isFailure(read)) throw read.error;
  await emitted(`
    export type Of<T, U> = ${of};
    export type Other = { d: 1 };
    type Hidden = ${hidden};
    export declare const value: ${value};
    export declare const own: Hidden;
    export {};
  `);

  const project = join(directory, "round-trip", "p");
  const trip = await RoundTrip.write(read.value, join(directory, "dts"), project);
  await expect(RoundTrip.differs(trip, tsc("typescript"))).resolves.toEqual(
    changed.map((name) => `module.ts: ${name}`),
  );
});

/** Writes the declarations a compiler emitted for {@link module}. */
async function emitted(declarations: string): Promise<void> {
  await mkdir(join(directory, "dts"), { recursive: true });
  await writeFile(join(directory, "dts/module.d.ts"), declarations);
}

async function module(source: string): Promise<string> {
  await writeFile(
    join(directory, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { strict: true, skipLibCheck: true } }),
  );
  const file = join(directory, "module.ts");
  await writeFile(file, source);
  return file;
}
