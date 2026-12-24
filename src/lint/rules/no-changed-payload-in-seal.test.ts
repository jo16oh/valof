import { expect, test } from "vite-plus/test";

import {
  ChangedPayloadInSeal,
  CompanionMismatch,
  fixtures,
  OverriddenFieldInPlugin,
  UnusedMember,
} from "../integration-tests/support.ts";

const run = fixtures(import.meta.url);

// A fixture binds several companions of one type, each to a name of its own.
const skip = [CompanionMismatch, UnusedMember];
const lint = async (fixture: string) => run.lint(fixture, { skip });
const messages = async (fixture: string) => run.messages(fixture, { skip });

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

test("reads the implSeal of a variant, a whole enum, a record, a held builder, an inline plugin, and a function that takes the steps of a known Val", async () => {
  expect(await lint("steps")).toEqual(
    at("steps", ["5:44", "9:57", "13:38", "14:38", "19:36", "24:39", "29:33", "35:31"]),
  );
});

test("leaves a field that a generic plugin replaces to the rule for plugins, and reports the rest", async () => {
  expect(await lint("plugin")).toEqual([
    { rule: OverriddenFieldInPlugin, at: "plugin.ts:7:40" },
    { rule: OverriddenFieldInPlugin, at: "plugin.ts:12:26" },
    ...at("plugin", ["17:81"]),
  ]);
});
