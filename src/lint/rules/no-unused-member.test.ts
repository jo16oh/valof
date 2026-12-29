import { describe, expect, test } from "vite-plus/test";

import {
  CompanionMismatch,
  DetachedVariant,
  UnusedMember,
  fixtures,
} from "../integration-tests/support.ts";

const { lint, messages } = fixtures(import.meta.url);

describe("what the rule finds", () => {
  test("reports a member nothing reads, and spares the one that is read", async () => {
    expect(await lint("dead-member")).toEqual([{ rule: UnusedMember, at: "dead-member.ts:4:3" }]);
  });

  test("reads a `Val.Record.companion` chain as a companion", async () => {
    expect(await lint("record-member")).toEqual([
      { rule: UnusedMember, at: "record-member.ts:4:3" },
    ]);
  });

  test("does not count a name `.impl` rejects as a member, and a record's own names only on a record", async () => {
    expect(await messages("reserved-names")).toEqual([
      "Id.equals is never read",
      "Id.update is never read",
      "Id.match is never read",
      "Id.Square is never read",
      "Id.dispatch is never read",
      "Id.thenable is never read",
      "Id.implTrait is never read",
      "Id.set is never read",
      "Shape.Circle.match is never read",
      "Shape.Circle.Square is never read",
      "Shape.sides is never read",
      "Named.greet is never read",
      "Named.match is never read",
      "Named.then is never read",
      "Tags.count is never read",
      // no-companion-mismatch reports a builder held under another name.
      "held is the companion for Held, and should be named Held",
      "Held.size is never read",
      "Spelled.size is never read",
      "plain is the companion for Plain, and should be named Plain",
      "Plain.set is never read",
    ]);
  });

  test("finds the reader in another file, through a renamed import", async () => {
    expect(await lint("renamed-import")).toEqual([
      { rule: UnusedMember, at: "renamed-import/user.ts:4:3" },
    ]);
  });

  test("follows a read made through a namespace import", async () => {
    expect(await lint("namespace-import")).toEqual([
      {
        rule: UnusedMember,
        at: "namespace-import/user.ts:4:3",
      },
    ]);
  });

  test("follows a read through a chain of renamed exports", async () => {
    expect(await lint("re-export-chain")).toEqual([
      { rule: UnusedMember, at: "re-export-chain/user.ts:4:3" },
    ]);
  });

  test("counts bracket access, destructuring and a renaming destructure as reads", async () => {
    expect(await lint("reads")).toEqual([]);
  });

  test("counts a member passed without a call, as a pipeline takes it, as a read", async () => {
    expect(await lint("unapplied")).toEqual([]);
  });

  test("collects the members of every implAssoc", async () => {
    expect(await messages("assoc")).toEqual([
      "Money.zero is never read",
      "Money.unit is never read",
    ]);
  });

  test("counts a member a later step's function takes, and collects those of every `.impl`", async () => {
    expect(await messages("prior-members")).toEqual([
      "Loud.hum is never read",
      "User.labelled is never read",
      "User.unread is never read",
      "User.loud is never read",
      "User.last is never read",
      "Shape.Circle.twice is never read",
      "Shape.Square.area is never read",
      "Shape.area is never read",
      "Coin.kept is never read",
      "Coin.spared is never read",
      "Coin.hum is never read",
      "Coin.again is never read",
      "Coin.elsewhere is never read",
    ]);
  });

  test("does not count a read of a name that shadows a step's parameter", async () => {
    const found = await messages("prior-members-shadowed");

    expect(found.filter((one) => !one.startsWith("Shape.via"))).toEqual(
      [
        "parameter",
        "renamed",
        "remaining",
        "element",
        "defaulted",
        "at",
        "constant",
        "hoisted",
        "declared",
        "classed",
        "looped",
        "caught",
        "switched",
        "ofRest",
      ].map((member) => `Shape.${member} is never read`),
    );
  });

  test("counts a member taken by a function declaration, or through parentheses", async () => {
    const found = await messages("prior-members-functions");

    expect(found.filter((one) => !one.startsWith("Coin.via"))).toEqual([
      "Coin.unread is never read",
    ]);
  });

  test("collects method shorthand and non-function members", async () => {
    expect(await lint("shorthand-and-const")).toEqual([
      { rule: UnusedMember, at: "shorthand-and-const.ts:3:3" },
      { rule: UnusedMember, at: "shorthand-and-const.ts:6:3" },
    ]);
  });

  test("reads through a builder chain, past its options and implSeal", async () => {
    expect(await lint("builder-chain")).toEqual([
      { rule: UnusedMember, at: "builder-chain.ts:6:5" },
    ]);
  });

  test("reads the members registered after an option step", async () => {
    expect(await lint("options")).toEqual([
      { rule: UnusedMember, at: "options.ts:14:50" },
      { rule: UnusedMember, at: "options.ts:22:48" },
      { rule: UnusedMember, at: "options.ts:32:29" },
      // A held builder is a companion under a second name.
      { rule: CompanionMismatch, at: "options.ts:36:7" },
      { rule: UnusedMember, at: "options.ts:37:39" },
    ]);
    // `option` has a type argument of its own, which is not the Val.
    expect((await messages("options"))[2]).toContain("User.hum");
  });

  test("keeps both declarations when two modules name a companion alike", async () => {
    expect(await lint("same-name")).toEqual([
      { rule: UnusedMember, at: "same-name/billing.ts:2:50" },
      { rule: UnusedMember, at: "same-name/orders.ts:2:50" },
    ]);
  });

  test("does not credit a read to a same-named companion in another file", async () => {
    expect(await lint("no-cross-file-credit")).toEqual([
      {
        rule: UnusedMember,
        at: "no-cross-file-credit/declaration.ts:2:50",
      },
    ]);
  });

  test("sees a builder held in a variable before its impl is called", async () => {
    expect(await lint("held-in-a-variable")).toEqual([
      {
        rule: CompanionMismatch,
        at: "held-in-a-variable.ts:2:7",
      },
      { rule: UnusedMember, at: "held-in-a-variable.ts:6:3" },
    ]);
  });

  test("leaves an unrelated library's impl alone", async () => {
    expect(await lint("foreign-impl")).toEqual([]);
  });

  test("says nothing about a companion with no members", async () => {
    expect(await lint("empty-impl")).toEqual([]);
  });
});

describe("what name resolution cannot reach", () => {
  test("reports a member that is only ever read through a computed key", async () => {
    expect(await lint("computed-key")).toEqual([
      { rule: UnusedMember, at: "computed-key.ts:2:57" },
    ]);
  });

  test("reads a function held in a const, and not one with a block body", async () => {
    expect(await lint("step-functions")).toEqual([
      { rule: UnusedMember, at: "step-functions.ts:2:26" },
    ]);
  });

  test("resolves members spread into the impl", async () => {
    expect(await lint("spread")).toEqual([{ rule: UnusedMember, at: "spread.ts:2:16" }]);
  });
});

describe("Trait members", () => {
  test("recognizes renamed and namespace value imports in companion and dyn calls", async () => {
    expect(await lint("trait-value-imports")).toEqual([]);
  });

  test("routes direct, bound, and destructured dyn reads to defaults or overrides", async () => {
    expect(await lint("trait-dispatch")).toEqual([
      { rule: UnusedMember, at: "trait-dispatch.ts:13:3" },
    ]);
  });

  test("counts a member read anywhere for a box that leaves where it was made", async () => {
    // A box passed through a helper or held in an array is read off a name the walk does not
    // follow. `explain` is read nowhere, so it stays dead.
    expect(await messages("escaped-dyn")).toEqual([
      "Dead.explain is never read",
      "Unused.explain is never read",
    ]);
  });

  test("credits an escaped box to the Val it names, and to no other", async () => {
    expect(await messages("escaped-named")).toEqual([
      "A.explain is never read",
      "B.run is never read",
      "B.explain is never read",
    ]);
  });

  test("follows a box read where it is made, so a key read elsewhere does not count", async () => {
    expect(await messages("followed-dyn")).toEqual(["A.explain is never read"]);
  });

  test("credits a box over several traits to each of them, read where it is made or escaped", async () => {
    expect(await messages("intersected-dyn")).toEqual([
      "A.run is never read",
      "B.run is never read",
    ]);
  });

  test("reads the form valof 0.12 and earlier accept, `Trait.dyn(Val, value)`", async () => {
    expect(await messages("legacy-dyn")).toEqual(["A.explain is never read"]);
  });

  test("resolves const objects and recursive spreads", async () => {
    expect(await lint("resolved-overrides")).toEqual([
      { rule: UnusedMember, at: "resolved-overrides.ts:3:62" },
    ]);
  });

  test("stops at objects that spread each other", async () => {
    expect(await lint("cyclic-spread")).toEqual([
      { rule: UnusedMember, at: "cyclic-spread.ts:3:19" },
    ]);
  });

  test("treats an unresolved override object conservatively", async () => {
    expect(await lint("unresolved-overrides")).toEqual([]);
  });

  test("reads a variant's override and a trait's default through the variant, and through its box", async () => {
    expect(await messages("variant-trait", { skip: [DetachedVariant] })).toEqual([
      "Loud.shout is never read",
      "Loud.hum is never read",
      "Loud.mute is never read",
      "Shape.Circle.hum is never read",
      "Shape.Square.shout is never read",
      "Shape.Dot.shout is never read",
    ]);
  });

  test("reads a box a variant's local name makes, held, destructured or passed on", async () => {
    expect(await messages("variant-dyn-forms", { skip: [DetachedVariant] })).toEqual([
      "Loud.held is never read",
      "Loud.destructured is never read",
      "Loud.escaped is never read",
      "Loud.unread is never read",
      "Shape.Held.unread is never read",
      "Shape.Sent.unread is never read",
    ]);
  });

  test("reads a box through a local name that is a companion, not a variant", async () => {
    expect(await messages("taken-dyn", { skip: [DetachedVariant] })).toEqual([
      "User.shout is never read",
      // `Circle.shout` counts for the variant too, since the name alone does not tell them apart.
      "Shape.Circle.hum is never read",
      "Shape.Square.shout is never read",
      "Shape.Square.hum is never read",
      "Circle.hum is never read",
    ]);
  });

  test("spares what a box may dispatch to where its companion is not known", async () => {
    expect(await messages("unresolved-dyn", { skip: [DetachedVariant] })).toEqual([
      // A followed box alone reads `taken`, and it is made through a variant.
      "User.taken is never read",
      "User.unread is never read",
      "Shape.Circle.unread is never read",
      "Other.Circle.unread is never read",
    ]);
  });

  test("does not spare an implementation of a trait other than the box's", async () => {
    expect(await messages("unresolved-dyn-other-trait")).toEqual([
      "Pet.shout is never read",
      "Pet.cry is never read",
    ]);
  });

  test("reads a trait's default through a box where no scanned file implements the trait", async () => {
    expect(await messages("unimplemented-dyn")).toEqual(["Loud.mute is never read"]);
  });

  test("credits a variant's escaped box to that variant", async () => {
    expect(await messages("variant-escaped-dyn")).toEqual(["Shape.Square.shout is never read"]);
  });

  test("reads the default of a trait a plugin implements", async () => {
    expect(await messages("plugin-trait")).toEqual(["Loud.mute is never read"]);
  });

  test("reads the traits a `Val.Record` declares, implemented by hand or by a plugin", async () => {
    expect(await messages("record-trait")).toEqual([
      "Counted.hidden is never read",
      "Tags.hidden is never read",
      "Loud.mute is never read",
    ]);
  });

  test.each(["plugin-trait-spelling", "plugin-trait-grouped-alias"])(
    "reads the traits a type declares in %s",
    async (fixture) => {
      expect(await messages(fixture)).toEqual(["Loud.mute is never read"]);
    },
  );

  test("reports a default that the enum and the variant read both override", async () => {
    expect(await messages("variant-overrides-enum-trait")).toEqual(["Loud.shout is never read"]);
  });

  test("does not credit a default that the enum overrides to a box it cannot name", async () => {
    expect(await messages("enum-trait-unnamed-box")).toEqual(["Loud.shout is never read"]);
  });

  test.each(["parenthesized-val", "held-val-builder"])(
    "finds the Val that implTrait is called for in %s",
    async (fixture) => {
      expect(await messages(fixture, { skip: [CompanionMismatch] })).toEqual([
        "Loud.shout is never read",
        "Loud.mute is never read",
        "User.shout is never read",
      ]);
    },
  );

  test("follows a trait through a namespace import", async () => {
    expect(await messages("namespace-trait")).toEqual(["Loud.shout is never read"]);
  });

  test("distinguishes overrides belonging to different Vals", async () => {
    expect(await lint("multiple-vals")).toEqual([
      { rule: UnusedMember, at: "multiple-vals.ts:3:62" },
      { rule: UnusedMember, at: "multiple-vals.ts:9:68" },
    ]);
  });
});

test("credits a variant's member through the enum and through a binding of its own", async () => {
  expect(await lint("enum", { skip: [DetachedVariant] })).toEqual([
    { rule: UnusedMember, at: "enum.ts:5:51" },
    { rule: UnusedMember, at: "enum.ts:6:55" },
    { rule: UnusedMember, at: "enum.ts:7:18" },
  ]);
  // One name on two variants and on the union is three members.
  expect(await messages("enum", { skip: [DetachedVariant] })).toEqual([
    "Shape.Circle.area is never read",
    "Shape.Square.area is never read",
    "Shape.area is never read",
  ]);
});

test("reads a variant named after a step or a companion function", async () => {
  expect(await messages("library-named-variant")).toEqual(["Cmd.impl.unread is never read"]);
});

test("registers a variant built through a builder held in a variable", async () => {
  expect(await lint("held-enum-builder", { skip: [CompanionMismatch] })).toEqual([
    { rule: UnusedMember, at: "held-enum-builder.ts:6:51" },
  ]);
});

test("counts a read off a companion named like an Object.prototype key", async () => {
  expect(await lint("prototype-key")).toEqual([]);
});
