import { expect, test } from "vite-plus/test";

import { SplitCompanion, fixtures } from "../integration-tests/support.ts";

const { lint, messages } = fixtures(import.meta.url);

test("says nothing when the companion sits beside the type it is for", async () => {
  expect(await lint("beside")).toEqual([]);
});

test("says nothing for a type named like an Object.prototype key, which no file imported", async () => {
  expect(await lint("prototype-key")).toEqual([]);
});

test("reports a companion for a type another file declares", async () => {
  expect(await lint("imported")).toEqual([
    {
      rule: SplitCompanion,
      at: "imported/companion.ts:5:28",
    },
  ]);
  expect(await messages("imported")).toEqual([
    "User is declared in another file, where its companion belongs",
  ]);
});

test("reports a type reached through a namespace, which is another module by definition", async () => {
  expect(await lint("namespaced")).toEqual([
    {
      rule: SplitCompanion,
      at: "namespaced/companion.ts:5:34",
    },
  ]);
});

test("sees the chain however `Val` was imported", async () => {
  expect(await lint("renamed-val")).toEqual([
    {
      rule: SplitCompanion,
      at: "renamed-val/companion.ts:5:30",
    },
  ]);
});

test("reports a Trait companion split from its declaration", async () => {
  expect(await lint("trait")).toEqual([{ rule: SplitCompanion, at: "trait/companion.ts:4:51" }]);
});

test("reports the companion of a `Val.Record` that declares a trait", async () => {
  expect(await lint("record-trait")).toEqual([
    { rule: SplitCompanion, at: "record-trait/companion.ts:5:48" },
  ]);
});

test("reports an Enum companion written beside an imported declaration", async () => {
  expect(await lint("enum")).toEqual([{ rule: SplitCompanion, at: "enum/companion.ts:7:37" }]);
});
