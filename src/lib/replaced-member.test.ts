import { describe, expect, test } from "vite-plus/test";

import { Enum, Trait, Val, type Final, type Self } from "./index.ts";

type Member = (self: unknown) => number;
const nine: Member = (_self) => 9;

type Counted = Trait<"Counted", {}, { count: (self: Self) => number }>;
const Counted = Trait.companion<Counted>().build();
type Named = Trait<
  "Named",
  {},
  {
    open: (self: Self) => number;
    preset: (self: Self) => number;
    fixed: Final<(self: Self) => number>;
  }
>;
const Named = Trait.companion<Named>()
  .impl(() => ({ preset: (_s) => 1, fixed: (_s) => 1 }))
  .build();

type Item = Val<"ReplacedItem", { n: number }, Counted & Named>;
type Bag = Val.Record<"ReplacedBag", { [key: string]: number }, Counted & Named>;
type Scores = Val.Record<"ReplacedScores", { [key: string]: number }>;
type Shape = Enum<"ReplacedShape", { A: { a: number }; B: { b: number } }, Counted & Named>;
type Part = Enum<"ReplacedPart", { A: { a: number } & Counted; B: { b: number } }>;

// Read from a variable, so no excess property check runs.
const show = { count: nine, show: nine };

describe("`implTrait` rejects an extra member that replaces one the companion has", () => {
  test("one that `impl`, `implAssoc` or a plugin registered", () => {
    const item = Val.companion<Item>().impl(() => ({ show: nine }));
    // @ts-expect-error `impl` registered `show`
    item.implTrait(Counted, () => show);
    const assoc = Val.companion<Item>().implAssoc(() => ({ show: nine }));
    // @ts-expect-error `implAssoc` registered `show`
    assoc.implTrait(Counted, () => show);
    const used = Val.companion<Item>().use((b) => b.impl(() => ({ show: nine })));
    // @ts-expect-error the plugin registered `show`
    used.implTrait(Counted, () => show);
    const bag = Val.Record.companion<Bag>().impl(() => ({ show: nine }));
    // @ts-expect-error `impl` registered `show`
    bag.implTrait(Counted, () => show);
    const shape = Enum.companion<Shape>().impl(() => ({ show: nine }));
    // @ts-expect-error `impl` registered `show`
    shape.implTrait(Counted, () => show);
    const part = Enum.companion<Part>().A.impl(() => ({ show: nine }));
    // @ts-expect-error the variant's `impl` registered `show`
    part.A.implTrait(Counted, () => show);
    const shapeAssoc = Enum.companion<Shape>().implAssoc(() => ({ show: nine }));
    // @ts-expect-error `implAssoc` registered `show`
    shapeAssoc.implTrait(Counted, () => show);
    const partAssoc = Enum.companion<Part>().A.implAssoc(() => ({ show: nine }));
    // @ts-expect-error the variant's `implAssoc` registered `show`
    partAssoc.A.implTrait(Counted, () => show);
  });

  test("one of another trait, whichever side implements it", () => {
    const item = Val.companion<Item>().implTrait(Named, () => ({ open: nine }));
    // @ts-expect-error the Val implements `open`
    item.implTrait(Counted, () => ({ count: nine, open: nine }));
    // @ts-expect-error the trait implements `preset`
    item.implTrait(Counted, () => ({ count: nine, preset: nine }));
    // @ts-expect-error the trait implements `fixed`
    item.implTrait(Counted, () => ({ count: nine, fixed: nine }));
  });

  test("a variant", () => {
    // @ts-expect-error `A` is a variant
    Enum.companion<Shape>().implTrait(Counted, () => ({ count: nine, A: nine }));
    // @ts-expect-error `A` is a variant
    Enum.companion<Shape>().use((b) => b.implTrait(Counted, () => ({ count: nine, A: nine })));
  });

  test("one that only some of a union's types have, or that a pattern matches", () => {
    const item = Val.companion<Item>().impl(() => ({ show: nine }));
    const either = show as { count: Member; show: Member } | { count: Member };
    // @ts-expect-error one of the two has `show`
    item.implTrait(Counted, () => either);
    // @ts-expect-error in a plugin too
    item.use((b) => b.implTrait(Counted, () => either));
    const pattern: { [name: `sh${string}`]: Member } & { count: Member } = { count: nine };
    // @ts-expect-error the pattern matches `show`
    item.implTrait(Counted, () => pattern);
  });

  test("inside a plugin, and in a plugin applied to a chain that has the member", () => {
    Val.companion<Item>().use((b) =>
      // @ts-expect-error the plugin registered `show`
      b.impl(() => ({ show: nine })).implTrait(Counted, () => show),
    );
    Val.companion<Item>().use((b) =>
      // @ts-expect-error the plugin's `implAssoc` registered `show`
      b.implAssoc(() => ({ show: nine })).implTrait(Counted, () => show),
    );
    const item = Val.companion<Item>().impl(() => ({ show: nine }));
    // @ts-expect-error the chain registered `show`
    item.use((b) => b.implTrait(Counted, () => show));
    // @ts-expect-error a step after it does not hide the clash
    item.use((b) => b.implTrait(Counted, () => show).implTrait(Named, () => ({ open: nine })));
    // @ts-expect-error nor does a plugin after it
    item.use((b) => b.implTrait(Counted, () => show).use((c) => c.impl(() => ({ other: nine }))));
    // @ts-expect-error a plugin that the plugin uses replaces it too
    item.use((b) => b.use((c) => c.implTrait(Counted, () => show)));
    Val.companion<Item>().use((b) =>
      // @ts-expect-error the outer plugin registered `show`
      b.impl(() => ({ show: nine })).use((c) => c.implTrait(Counted, () => show)),
    );
  });
});

test("a plugin's member that only some of a union's types have cannot replace a record's own", () => {
  const either = { other: nine } as { set: Member } | { other: Member };
  // @ts-expect-error one of the two has `set`
  Val.Record.companion<Scores>().use((b) => b.impl(() => either));
  // @ts-expect-error one of the two has `set`
  Val.Record.companion<Scores>().use((b) => b.implAssoc(() => either));
});

describe("`implTrait` still accepts", () => {
  test("a free extra member, an override of a default, and two traits on one companion", () => {
    const Item = Val.companion<Item>()
      .impl(() => ({ show: (item) => item.n }))
      .implTrait(Counted, ({ show: shown }) => ({ count: (item) => shown(item) + 1, free: nine }))
      .implTrait(Named, () => ({
        open: (item) => item.n,
        preset: (item) => item.n + 2,
        free: nine,
      }))
      .build();
    const item = Item.seal({ n: 1 });
    expect([Item.show(item), Item.count(item), Item.preset(item), Item.fixed(item)]).toEqual([
      1, 2, 3, 1,
    ]);
  });

  test("a trait that leaves no member open, with no function, in a plugin", () => {
    type Whole = Trait<"Whole", {}, { all: (self: Self) => number }>;
    const Whole = Trait.companion<Whole>()
      .impl(() => ({ all: (_s) => 7 }))
      .build();
    type Unit = Val<"ReplacedUnit", { n: number }, Whole>;
    const Unit = Val.companion<Unit>()
      .impl(() => ({ show: nine }))
      .use((b) => b.implTrait(Whole))
      .build();
    expect(Unit.all(Unit.seal({ n: 1 }))).toBe(7);
  });

  test("a variant's name in another variant's own trait", () => {
    const Part = Enum.companion<Part>()
      .A.implTrait(Counted, () => ({ count: (part) => part.a, B: nine }))
      .build();
    expect(Part.A.count(Part.A.create({ a: 4 }))).toBe(4);
  });
});
