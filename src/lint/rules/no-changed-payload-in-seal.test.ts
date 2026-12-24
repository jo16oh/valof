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

/** The rule's findings at these places in one fixture. */
const at = (file: string, places: readonly string[]) =>
  places.map((place) => ({ rule: ChangedPayloadInSeal, at: `${file}.ts:${place}` }));

test("reports a value computed from the payload and passed to seal", async () => {
  expect(await lint("value")).toEqual(
    at("value", ["5:31", "10:79", "15:31", "20:34", "26:34", "33:51", "38:35"]),
  );
});

test("reports a field changed in the object passed to seal, once per object", async () => {
  expect(await lint("fields")).toEqual(
    at("fields", ["8:39", "12:43", "16:39", "20:39", "24:58", "31:25", "36:54", "40:55", "46:41"]),
  );
});

test("reports the result of a function it does not read, but not one that builds a child's Val", async () => {
  expect(await lint("calls")).toEqual(
    at("calls", [
      "11:31",
      "15:46",
      "19:54",
      "23:33",
      "28:26",
      "35:41",
      "39:36",
      "43:35",
      "48:39",
      "54:37",
      "60:38",
      "64:53",
    ]),
  );
  expect(new Set(await messages("calls"))).toEqual(
    new Set([
      "a seal must not change its payload, and this function may; if it does, call it before the seal, such as in an `.implAssoc` member, and let the seal reject a payload that still needs the change; if it does not, hold its result in a const and pass the const",
    ]),
  );
});

test("reads the implSeal of a variant, a whole enum, a record, a held builder, an inline plugin, and a function that takes the steps of a known Val", async () => {
  expect(await lint("steps")).toEqual(
    at("steps", ["5:52", "9:65", "13:46", "18:49", "23:47", "28:41", "34:39"]),
  );
});

test("follows a const, a rest element, a copy, a fallback and arithmetic to the received value", async () => {
  expect(await lint("followed")).toEqual(
    at("followed", [
      "9:49",
      "15:19",
      "22:25",
      "29:25",
      "36:25",
      "44:27",
      "51:25",
      "56:39",
      "60:54",
      "65:68",
      "72:25",
      "78:31",
      "83:19",
      "89:49",
      "96:19",
      "103:28",
      "109:18",
      "117:28",
    ]),
  );
});

test("says that a change is one, rather than that a function may make it", async () => {
  const found = await Promise.all(["value", "fields", "followed"].map(messages));
  expect(new Set(found.flat())).toEqual(
    new Set([
      "a seal must not change its payload; change it before the seal, such as in an `.implAssoc` member, and let the seal reject a payload that still needs the change",
    ]),
  );
});

test("spares a child being sealed, a call held in a const, and a change outside implSeal", async () => {
  expect(await lint("spared")).toEqual([]);
});

test("ends on a const that refers to itself, as an editor sends it while it is typed", async () => {
  const [value] = files("value");
  const text = `import { Val } from "valof";
Val.companion<X>().implSeal((v, seal) => { const next = next.trim(); return seal(next); });`;
  expect(await run.lint("value", { skip, overlay: new Map([[value!, text]]) })).toEqual([]);
});
