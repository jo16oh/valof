import { expect, test } from "vite-plus/test";

import {
  ChangedPayloadInSeal,
  CompanionMismatch,
  fixtures,
  UnusedMember,
} from "../integration-tests/support.ts";

const { files, ...run } = fixtures(import.meta.url);

// A fixture binds several companions of one type, each to a name of its own.
const skip = [CompanionMismatch, UnusedMember];
const lint = async (fixture: string) => run.lint(fixture, { skip });
const messages = async (fixture: string) => run.messages(fixture, { skip });

const REPLACED =
  "a plugin that replaces a field skips the seal of a Val the field may hold; pass the payload as it is, and change the field in each companion's own steps";

/** The findings about a field that a plugin replaces, without the ones about a whole value. */
const replacedFields = async (fixture: string, overlay = new Map<string, string>()) => {
  const options = { skip, overlay };
  const said = await run.messages(fixture, options);

  return (await run.lint(fixture, options)).filter((_, index) => said[index] === REPLACED);
};

/** The rule's findings at these places in one fixture. */
const at = (file: string, places: readonly string[]) =>
  places.map((place) => ({ rule: ChangedPayloadInSeal, at: `${file}.ts:${place}` }));

test("reports each value passed to seal other than the one the function receives", async () => {
  expect(await lint("replaced")).toEqual(
    at("replaced", [
      "12:33",
      "16:31",
      "22:17",
      "27:32",
      "31:31",
      "35:41",
      "41:17",
      "49:17",
      "55:47",
      "61:41",
      "61:58",
    ]),
  );
  expect(new Set(await messages("replaced"))).toEqual(
    new Set([
      "a seal must pass the value it receives to the default `seal`, as in `(value, seal) => seal(value)`; build any other payload before calling the seal, in an `.implAssoc` member or `.implCreate`",
    ]),
  );
});

test("spares the received value under a type assertion or in a const", async () => {
  expect(await lint("spared")).toEqual([]);
});

test("reads the implSeal of a variant, a record, a held builder, an inline plugin, and a function that takes the steps of a known Val", async () => {
  expect(await lint("steps")).toEqual(
    at("steps", ["6:44", "10:57", "14:38", "15:38", "20:36", "25:39", "30:33", "36:51", "40:44"]),
  );
});

test("spares another library's builder, whose steps and types have the same names", async () => {
  expect(await lint("unrelated")).toEqual([]);
  expect(await lint("unrelated-import")).toEqual([]);
});

test("spares another library's builder inside a plugin and beside a companion", async () => {
  expect(await lint("unrelated-inside")).toEqual([]);
});

test("reads a step by the function its builder belongs to, where functions nest or share a name", async () => {
  expect(await replacedFields("plugin-nested")).toEqual(
    at("plugin-nested", ["18:64", "28:40", "33:73"]),
  );
  expect(await lint("plugin-nested")).toHaveLength(3);
});

test("reports a plugin's implSeal at the field it replaces, and at the whole value where it replaces none", async () => {
  expect(await lint("plugin")).toEqual(at("plugin", ["7:40", "12:26", "17:90"]));
  const [replaced, , copied] = await messages("plugin");
  expect([replaced, copied]).toEqual([
    REPLACED,
    expect.stringMatching(/^a seal must pass the value it receives/),
  ]);
});

test("reports a field written after a spread in what a generic plugin passes to seal", async () => {
  expect(await lint("plugin-seal")).toEqual(
    at("plugin-seal", [
      "8:40",
      "12:83",
      "17:54",
      "22:48",
      "26:55",
      "32:74",
      "36:53",
      "40:40",
      "44:52",
      "48:55",
      "52:40",
      "56:40",
      "60:40",
      "64:40",
      "68:40",
      "76:28",
      "83:48",
      "87:48",
      "92:55",
    ]),
  );
});

test("reads Object.assign as a spread of its arguments", async () => {
  expect(await replacedFields("plugin-assign")).toEqual(at("plugin-assign", ["6:55", "10:58"]));
});

test("follows a const to the object or the gate it holds, but not a let or a name that shadows it", async () => {
  expect(await replacedFields("plugin-held")).toEqual(
    at("plugin-held", ["7:26", "22:26", "31:49", "35:50"]),
  );
});

test("reports the value passed to a record's set, with the record first or last", async () => {
  expect(await lint("plugin-record")).toEqual(at("plugin-record", ["7:85", "8:78"]));
});

test("reports in a function written with `satisfies CompanionPlugin`", async () => {
  expect(await replacedFields("plugin-satisfies")).toEqual(
    at("plugin-satisfies", ["7:40", "11:38", "15:40", "18:40", "21:48"]),
  );
});

test("follows a const that holds createCompanionPlugin(), but not a parameter that shadows it", async () => {
  expect(await lint("plugin-creator")).toEqual(
    at("plugin-creator", ["6:73", "8:60", "13:40", "18:60", "26:79", "30:40"]),
  );
});

test("reports in a function that takes the steps of a type parameter", async () => {
  expect(await lint("plugin-steps")).toEqual(
    at("plugin-steps", ["7:47", "11:40", "16:42", "19:40", "23:43", "27:76", "31:42", "36:43"]),
  );
});

test("finds no replaced field in a payload spread last, an object not sealed, and a plugin that knows its Val", async () => {
  expect(await replacedFields("plugin-spared")).toEqual([]);
});

test("reports in a later step, but not what goes to a member that an earlier step registered", async () => {
  expect(await lint("plugin-prior-members")).toEqual(at("plugin-prior-members", ["9:70", "37:63"]));
});

test("reads the steps on both sides of an option step", async () => {
  expect(await lint("plugin-options")).toEqual(at("plugin-options", ["6:70", "10:40"]));
});

test("ends on a const that spreads itself, as an editor sends it while it is typed", async () => {
  const [held] = files("plugin-held");
  const text = `import { createCompanionPlugin } from "valof";
createCompanionPlugin()((b) => b.implSeal((v, seal) => { const next = { ...next }; return seal(next); }));`;
  expect(await replacedFields("plugin-held", new Map([[held!, text]]))).toEqual([]);
});

test.each([
  "const p = q; const q = p; p()((b) => b);",
  "createCompanionPlugin()((b) => { const c = c.implAssoc(() => ({})); return c.impl(() => ({})); });",
])("ends on consts that hold themselves or each other: %s", async (text) => {
  const [held] = files("plugin-held");
  const overlay = new Map([[held!, `import { createCompanionPlugin } from "valof";\n${text}`]]);
  expect(await replacedFields("plugin-held", overlay)).toEqual([]);
});
