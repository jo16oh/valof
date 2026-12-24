import { expect, test } from "vite-plus/test";

import {
  ChangedPayloadInSeal,
  fixtures,
  OverriddenFieldInPlugin,
} from "../integration-tests/support.ts";

const { files, lint, messages } = fixtures(import.meta.url);

/** The rule's findings at these places in one fixture. */
const at = (file: string, places: readonly string[]) =>
  places.map((place) => ({ rule: OverriddenFieldInPlugin, at: `${file}.ts:${place}` }));

test("reports a field written after a spread in what a generic plugin passes to seal", async () => {
  expect(await lint("seal")).toEqual(
    at("seal", [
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
  expect((await messages("seal"))[0]).toBe(
    "a plugin that replaces a field skips the seal of a Val the field may hold; pass the payload as it is, and change the field in each companion's own steps",
  );
});

test("reads Object.assign as a spread of its arguments", async () => {
  expect(await lint("assign")).toEqual(at("assign", ["6:55", "10:58"]));
});

test("follows a const to the object or the gate it holds, but not a let or a name that shadows it", async () => {
  expect(await lint("held")).toEqual(at("held", ["7:26", "22:26", "31:49", "35:50"]));
});

test("reports the value passed to a record's set, with the record first or last", async () => {
  expect(await lint("record")).toEqual(at("record", ["7:85", "8:78"]));
});

test("reports in a function that takes the steps of a type parameter", async () => {
  expect(await lint("steps")).toEqual(
    at("steps", ["7:47", "11:40", "16:42", "19:40", "23:43", "27:76", "31:42"]),
  );
});

test("spares a payload spread last, an object not sealed, and a plugin that knows its Val", async () => {
  expect(await lint("spared", { skip: [ChangedPayloadInSeal] })).toEqual([]);
});

test("reports in a later step, but not what goes to a member that an earlier step registered", async () => {
  expect(await lint("prior-members")).toEqual(at("prior-members", ["9:70", "37:63"]));
});

test("reads the steps on both sides of an option step", async () => {
  expect(await lint("options")).toEqual(at("options", ["6:70", "10:40"]));
  // `no-changed-payload-in-seal` reports the same places where this rule misses a step.
  expect(new Set(await messages("options"))).toEqual(
    new Set([expect.stringContaining("a plugin that replaces a field")]),
  );
});

test("ends on a const that spreads itself, as an editor sends it while it is typed", async () => {
  const [held] = files("held");
  const text = `import { createPlugin } from "valof";
createPlugin()((b) => b.implSeal((v, seal) => { const next = { ...next }; return seal(next); }));`;
  expect(await lint("held", { overlay: new Map([[held!, text]]) })).toEqual([]);
});
