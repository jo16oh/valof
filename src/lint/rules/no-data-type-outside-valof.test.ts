import { expect, test } from "vite-plus/test";

import { DataTypeOutsideValof, cli, fixtures, lint } from "../integration-tests/support.ts";
import { Options } from "../shared/options.ts";

const { files, lint: run } = fixtures(import.meta.url);

async function reported(
  settings: { constraints?: boolean; extraction?: boolean },
  file = "domain",
): Promise<string[]> {
  return (
    await lint(files(file), Options.create({ enable: { "no-data-type-outside-valof": settings } }))
  )
    .filter(({ kind }) => kind === DataTypeOutsideValof)
    .map(({ at: { line, column }, message }) => `${line}:${column} ${message}`);
}

function data(name: string): string {
  return `${name} declares a data type outside Valof; model it as a Val, an Enum or a Trait`;
}
function primitive(name: string): string {
  return `${name} names a primitive type outside Valof; make it a Val, or Payload<…> for a payload`;
}

test("runs only when enabled", async () => {
  expect((await run("domain")).filter(({ rule }) => rule === DataTypeOutsideValof)).toEqual([]);
});

test("reports a named data or primitive type outside Valof, and spares Valof types, functions and classes", async () => {
  expect(await reported({})).toEqual([
    `9:13 ${data("Row")}`,
    `10:18 ${data("Props")}`,
    `13:13 ${primitive("UserId")}`,
    `14:13 ${primitive("Status")}`,
    `15:13 ${data("Ids")}`,
    `16:13 ${data("Partialed")}`,
    "23:29 Name is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate",
    `38:13 ${primitive("Flag")}`,
    `39:13 ${primitive("Code")}`,
  ]);
});

test("takes a `Val.Record` as a Valof type, in a union too, and not another library's `Record`", async () => {
  expect(await reported({}, "record")).toEqual([
    "11:47 Shape is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate",
  ]);
});

test("takes the trait a `Val.Record` declares, by name or written in place", async () => {
  expect(await reported({}, "record-trait")).toEqual([]);
});

test("reads a Valof type written through a namespace import", async () => {
  expect(await reported({}, "namespace-import")).toEqual([
    `5:13 ${data("Row")}`,
    `18:44 ${data("Foreign")}`,
    `19:47 ${data("Table")}`,
  ]);
});

test("reports constraints and types taken out of values, each only when asked", async () => {
  const added = async (settings: Parameters<typeof reported>[0]): Promise<string[]> => {
    const always = new Set(await reported({}));
    return (await reported(settings)).filter((one) => !always.has(one));
  };
  expect(await added({ constraints: true })).toEqual([
    "29:32 this constraint declares a data shape; write a Trait or an Enum",
  ]);
  expect(await added({ extraction: true })).toEqual([
    "30:13 Made takes its type out of a value; declare a Val instead",
  ]);
});

test("spares an intersection with CompanionBuilderState, in a constraint or a named type", async () => {
  expect(await reported({ constraints: true }, "plugin")).toEqual([
    "14:33 this constraint declares a data shape; write a Trait or an Enum",
    `20:13 ${data("Pair")}`,
    `23:53 ${data("Foreign")}`,
    `27:74 ${data("Tallies")}`,
    `28:71 ${data("BadQualified")}`,
  ]);
});

test("spares only Valof's own CompanionBuilderState, where another is in scope", async () => {
  expect(await reported({}, "plugin-namespace")).toEqual([
    `8:47 ${data("Renamed")}`,
    `9:53 ${data("Foreign")}`,
  ]);
});

test("spares the type argument of CompanionPlugin.create and CompanionPlugin", async () => {
  expect(
    await reported({ constraints: true, extraction: true }, "create-companion-plugin"),
  ).toEqual([]);
});

test("spares a payload type in a plugin's type arguments, and not in another call's", async () => {
  const outside =
    "Named is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate";
  expect(await reported({}, "plugin-payload")).toEqual([
    `13:28 ${outside}`,
    `15:56 ${outside}`,
    `19:38 ${outside}`,
    `20:64 ${outside}`,
    `22:34 ${outside}`,
  ]);
});

test("spares a payload type under `val` or `readPayload` in a plugin's state, and not under another key or outside the state", async () => {
  const outside =
    "Named is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate";
  expect(await reported({}, "plugin-state")).toEqual([
    `11:57 ${outside}`,
    `12:13 ${data("Bare")}`,
    `12:27 ${outside}`,
    `13:24 ${data("NotState")}`,
    `13:49 ${outside}`,
    `14:46 ${outside}`,
    `17:58 ${outside}`,
  ]);
});

test("spares the type arguments of CompanionBuilderState, and not a payload type beside them", async () => {
  expect(await reported(EVERY, "plugin-state-arguments")).toEqual([
    "19:9 Named is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate",
  ]);
});

test("spares an object nested in the payload of a Val, a variant or a `Val.Record`", async () => {
  expect(await reported({}, "nested")).toEqual([]);
});

test("spares the data types in a function type's signature, and reports the others beside it", async () => {
  expect(await reported(EVERY, "function-types")).toEqual([
    "14:34 Named is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate",
    `15:13 ${data("Handlers")}`,
    `16:44 ${data("Mixed")}`,
    `17:13 ${data("Method")}`,
    `18:18 ${data("Reader")}`,
    "21:34 this constraint declares a data shape; write a Trait or an Enum",
    "25:13 TakesQuery takes its type out of a value; declare a Val instead",
    "26:13 ReturnsExtracted takes its type out of a value; declare a Val instead",
  ]);
});

test("spares what a Valof type holds: a payload type at any depth, and a type taken out of a value", async () => {
  expect(await reported({ extraction: true }, "valof-types")).toEqual([]);
});

test("takes a payload type in the function passed to implSeal or implCreate, not in a variant's impl", async () => {
  expect(await reported({}, "impl")).toEqual([
    "7:41 Name is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate",
  ]);
});

test("takes a type out of a value below the top too, besides its data, when asked", async () => {
  const always = new Set(await reported({}, "extracted"));
  expect([...always]).toEqual([`3:13 ${data("Wrapped")}`]);
  const added = (await reported({ extraction: true }, "extracted")).filter(
    (one) => !always.has(one),
  );
  expect(added).toEqual([
    "2:13 Labeler takes its type out of a value; declare a Val instead",
    "3:13 Wrapped takes its type out of a value; declare a Val instead",
  ]);
});

const EVERY = { constraints: true, extraction: true };

test("spares a type that the file does not export, in an exported signature too", async () => {
  expect(await reported(EVERY, "unexported")).toEqual([`26:6 ${data("Shown")}`]);
});

test("reports a type exported in place, by a list, under another name or by default", async () => {
  expect(await reported(EVERY, "export-routes")).toEqual([
    `1:6 ${data("Listed")}`,
    `2:6 ${data("Renamed")}`,
    `3:11 ${data("Defaulted")}`,
    `9:13 ${data("Direct")}`,
  ]);
  expect((await reported(EVERY, "export-default")).toSorted()).toEqual([
    `1:11 ${data("Assigned")}`,
    `1:26 ${data("Props")}`,
  ]);
});

test("reports a constraint on a type that the file does not export", async () => {
  expect(await reported(EVERY, "unexported-constraint")).toEqual([
    "1:23 this constraint declares a data shape; write a Trait or an Enum",
  ]);
});

test("follows a payload type through a renamed import, and spares a type of the same name from the file or a package", async () => {
  const outside = (name: string): string =>
    `${name} is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate`;
  expect((await reported({}, "payload")).toSorted()).toEqual([
    `3:30 ${outside("Named")}`,
    `6:32 ${outside("Imported")}`,
  ]);
});

test("reads `Empty` from `valof` as a data type, and not another type named `Empty`", async () => {
  expect((await reported(EVERY, "empty")).toSorted()).toEqual([
    "3:24 Empty is a payload type; use it in a Valof type, or in the function passed to implSeal or implCreate",
    `4:13 ${data("Named")}`,
    `5:13 ${data("Renamed")}`,
    `6:13 ${data("Qualified")}`,
    "8:32 this constraint declares a data shape; write a Trait or an Enum",
  ]);
});

test("leaves a declaration file alone", async () => {
  expect(await reported({}, "declared.d")).toEqual([]);
});

const UNDER = "src/lint/rules/fixtures/no-data-type-outside-valof";

test("is enabled on the command line, with its settings after an equals sign", () => {
  expect(cli(UNDER, "--enable", "no-data-type-outside-valof").stdout).toContain(
    "domain.ts:9:13  no-data-type-outside-valof",
  );
  const constraints = cli(UNDER, "--enable=no-data-type-outside-valof=constraints").stdout;
  expect(constraints).toContain("domain.ts:29:32  no-data-type-outside-valof");
  expect(constraints).not.toContain("domain.ts:30:13");
  const both = cli(UNDER, "--enable=no-data-type-outside-valof=constraints,extraction").stdout;
  expect(both).toContain("domain.ts:29:32  no-data-type-outside-valof");
  expect(both).toContain("domain.ts:30:13  no-data-type-outside-valof");
});

test.each(["no-unused-member", "typo"])(
  "refuses to enable a rule not off by default: %s",
  (name) => {
    const { status, stderr } = cli(UNDER, "--enable", name);
    expect(status).toBe(2);
    expect(stderr).toBe(
      `valof-lint: no rule off by default called "${name}"\n  rules off by default: no-data-type-outside-valof`,
    );
  },
);

test("says so when the flag is given no rule", () => {
  const { status, stderr } = cli(UNDER, "--enable");
  expect(status).toBe(2);
  expect(stderr).toBe("valof-lint: --enable needs a rule");
});

test("refuses a setting it does not take", () => {
  const { status, stderr } = cli(UNDER, "--enable", "no-data-type-outside-valof=typo");
  expect(status).toBe(2);
  expect(stderr).toBe(
    'valof-lint: no setting called "typo"\n  known settings: constraints, extraction',
  );
});
