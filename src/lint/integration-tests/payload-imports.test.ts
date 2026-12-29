import { globSync } from "node:fs";

import { expect, test } from "vite-plus/test";

import { Options } from "../shared/options.ts";
import { inProject, json, type Tree } from "./resolver/project.ts";
import { DataTypeOutsideValof, lint } from "./support.ts";

/** A module exporting the payload type `Named` in every way, beside a `Status` that is a Val. */
const ROW = `import type { Payload, Val } from "valof";
export type Named = Payload<{ name: string }>;
type Inner = Payload<{ name: string }>;
export type { Inner as Outer };
export type Status = Val<"Status", { code: number }>;
export default Named;
`;

const PROJECT: Tree = {
  files: {
    "tsconfig.json": json({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }),
    "src/row.ts": ROW,
    "src/barrel.ts": 'export * from "./row";\n',
    "src/named.ts": 'export { type Named as Again, default } from "./row";\n',
    "src/through.ts":
      'import type Local from "./row";\nexport type { Local };\nexport default Local;\n',
    "src/equals.ts":
      'import type { Payload } from "valof";\ntype Row = Payload<1>;\nexport = Row;\n',
    "src/status.ts":
      'import type { Payload } from "valof";\nexport type Status = Payload<string>;\n',
    "src/outside.ts": 'export * from "some-package";\n',
    "packages/shared/package.json": json({ name: "@acme/shared", exports: "./src/index.ts" }),
    "packages/shared/src/index.ts": 'export * from "./shared";\n',
    "packages/shared/src/shared.ts": ROW,
  },
  links: { "node_modules/@acme/shared": "packages/shared" },
};

/** The names reported as payload types in a module that imports with `line` and takes a `type`. */
async function reported(line: string, type: string): Promise<string[]> {
  const files = {
    ...PROJECT.files,
    "src/app.ts": `${line}\nexport const f = (row: ${type}) => row;`,
  };
  const findings = await inProject({ ...PROJECT, files }, (dir) =>
    lint(
      globSync(`${dir}/{src,packages/*/src}/**/*.ts`),
      Options.create({ enable: { "no-data-type-outside-valof": {} } }),
    ),
  );

  return findings
    .filter(({ file, kind }) => kind === DataTypeOutsideValof && file.endsWith("/src/app.ts"))
    .map(({ message }) => message.replace(/ is a payload type;.*/, ""));
}

test.each([
  ['import type { Named } from "./row";', "Named"],
  ['import type { Named as Renamed } from "./row";', "Renamed"],
  ['import type { Outer } from "./row";', "Outer"],
  ['import type { Named } from "@/row";', "Named"],
  ['import type { Named } from "@acme/shared";', "Named"],
  ['import type { Named } from "./barrel";', "Named"],
  ['import type { Again } from "./named";', "Again"],
  ['import type Renamed from "./row";', "Renamed"],
  ['import type Named from "./named";', "Named"],
  ['import type { default as Named } from "./row";', "Named"],
  ['import type { Local } from "./through";', "Local"],
  ['import type Named from "./through";', "Named"],
  ['import type Row from "./equals";', "Row"],
])("reports a payload type of the project imported with `%s`", async (line, type) => {
  expect(await reported(line, type)).toEqual([type]);
});

test.each([
  { form: "a package", line: 'import type { Named } from "some-package";', type: "Named" },
  {
    form: "a package under another name",
    line: 'import type { Other as Named } from "some-package";',
    type: "Named",
  },
  { form: "a package's default", line: 'import type Named from "some-package";', type: "Named" },
  { form: "a file outside the run", line: 'import type { Named } from "./gone";', type: "Named" },
  { form: "a barrel's package", line: 'import type { Named } from "./outside";', type: "Named" },
  { form: "a Val's module", line: 'import type { Status } from "./row";', type: "Status" },
  { form: "no import", line: "", type: "Named" },
])("spares a type that has a payload type's name, from $form", async ({ line, type }) => {
  expect(await reported(line, type)).toEqual([]);
});

test("spares a type parameter that shadows an imported payload type", async () => {
  const line = `import type { Named } from "./row";
export const same = <Named>(named: Named): Named => named;`;
  expect(await reported(line, "string")).toEqual([]);
});
