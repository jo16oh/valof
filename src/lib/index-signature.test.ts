import { describe, expect, test } from "vite-plus/test";

import { Enum, Trait, Val, type Final, type Self } from "./index.ts";

// A member that an index signature hides. A companion registers it at run time, in place of its own.
type Member = (self: unknown) => number;
type Hiding = { [name: string]: Member } & { count: Member };

const nine: Member = (_self) => 9;
const hiding: Hiding = { count: nine, seal: nine, set: nine, total: nine };

type Countable = Trait<
  "Countable",
  {},
  { count: (self: Self) => number; total: Final<(self: Self) => number> }
>;
const Countable = Trait.companion<Countable>()
  .impl(() => ({ total: (_s) => 1 }))
  .build();

type Plain = Val<"IndexPlain", { n: number }>;
type Item = Val<"IndexItem", { n: number }, Countable>;
type Bag = Val.Record<"IndexBag", { [key: string]: number }, Countable>;
type Scores = Val.Record<"IndexScores", { [key: string]: number }>;
type Shape = Enum<"IndexShape", { Circle: { r: number }; Square: { side: number } }>;
type Counted = Enum<"IndexCounted", { A: { a: number }; B: { b: number } }, Countable>;
type Part = Enum<"IndexPart", { A: { a: number } & Countable; B: { b: number } }>;

describe("a type with an index signature is rejected in what a step's function returns", () => {
  test("`implTrait`, on every companion and in a plugin", () => {
    // @ts-expect-error it can hide `seal` or a `Final` member
    Val.companion<Item>().implTrait(Countable, () => hiding);
    // @ts-expect-error it can hide `set`
    Val.Record.companion<Bag>().implTrait(Countable, () => hiding);
    // @ts-expect-error every companion rejects the same names
    Enum.companion<Counted>().implTrait(Countable, () => hiding);
    // @ts-expect-error it can hide the variant's `seal`
    Enum.companion<Part>().A.implTrait(Countable, () => hiding);
    // @ts-expect-error a plugin's builder has the same steps
    Val.companion<Item>().use((b) => b.implTrait(Countable, () => hiding));
  });

  test("`impl` and `implAssoc`, on every companion and in a plugin", () => {
    // @ts-expect-error it can hide `seal`
    Val.companion<Plain>().impl(() => hiding);
    // @ts-expect-error it can hide `seal`
    Val.companion<Plain>().implAssoc(() => hiding);
    // @ts-expect-error it can hide a variant
    Enum.companion<Shape>().impl(() => hiding);
    // @ts-expect-error it can hide a variant
    Enum.companion<Shape>().implAssoc(() => hiding);
    // @ts-expect-error it can hide the variant's `seal`
    Enum.companion<Shape>().Circle.impl(() => hiding);
    // @ts-expect-error it can hide the variant's `seal`
    Enum.companion<Shape>().Circle.implAssoc(() => hiding);
    // @ts-expect-error a plugin's builder has the same steps
    Val.companion<Plain>().use((b) => b.impl(() => hiding));
    // @ts-expect-error a plugin's builder has the same steps
    Val.companion<Plain>().use((b) => b.implAssoc(() => hiding));
    const loose: { [name: string]: Member } = {};
    // @ts-expect-error it can hide a member of the trait
    Trait.companion<Countable>().implAssoc(() => loose);
  });

  test("whatever the signature's values are, and in one type of a union", () => {
    // oxlint-disable-next-line no-explicit-any -- the values a caught or parsed object has
    const anything: { [name: string]: any } & { count: Member } = hiding;
    // @ts-expect-error a value of `any` can be a `seal`
    Val.companion<Item>().implTrait(Countable, () => anything);
    const either = hiding as Hiding | { count: Member; other: Member };
    // @ts-expect-error one of the two has the signature
    Val.companion<Item>().implTrait(Countable, () => either);
  });

  test("where a pattern matches a reserved name or a `Final` member", () => {
    const seals: { [name: `se${string}`]: Member } & { count: Member } = { count: nine };
    // @ts-expect-error the pattern matches `seal`
    Val.companion<Item>().implTrait(Countable, () => seals);
    // @ts-expect-error the pattern matches `seal`
    Val.companion<Plain>().impl(() => seals);
    const totals: { [name: `to${string}`]: Member } & { count: Member } = { count: nine };
    // @ts-expect-error the pattern matches `total`
    Val.companion<Item>().implTrait(Countable, () => totals);
    const free: { [name: `to${string}`]: Member } = {};
    // @ts-expect-error the pattern matches `total`
    Trait.companion<Countable>().implAssoc(() => free);
    const reserved: { [name: `se${string}`]: Member } & { other: Member } = { other: nine };
    // @ts-expect-error the pattern matches `seal`
    Trait.companion<Countable>().implAssoc(() => reserved);
    // @ts-expect-error the pattern matches `seal`
    Enum.companion<Shape>().impl(() => reserved);
    // @ts-expect-error the pattern matches `seal`
    Enum.companion<Shape>().implAssoc(() => reserved);
  });

  test("where the trait leaves no member open, so the function is optional", () => {
    type Done = Trait<
      "IndexDone",
      {},
      { open: (self: Self) => number; total: Final<(self: Self) => number> }
    >;
    const Done = Trait.companion<Done>()
      .impl(() => ({ open: (_s) => 1, total: (_s) => 1 }))
      .build();
    type Whole = Val<"IndexWhole", { n: number }, Done>;
    const totals: { [name: `to${string}`]: Member } = {};
    // @ts-expect-error the pattern matches `total`
    Val.companion<Whole>().implTrait(Done, () => totals);
  });

  test("where a pattern matches a name of a record's or an enum's companion", () => {
    const sets: { [name: `set${string}`]: Member } & { count: Member } = { count: nine };
    // @ts-expect-error the pattern matches `set`
    Val.Record.companion<Bag>().implTrait(Countable, () => sets);
    // @ts-expect-error the pattern matches `set`
    Val.Record.companion<Scores>().impl(() => sets);
    // @ts-expect-error the pattern matches `set`
    Val.Record.companion<Scores>().implAssoc(() => sets);
    // `set` is free on a Val.
    Val.companion<Plain>().impl(() => sets);
    const circles: { [name: `Circ${string}`]: Member } & { count: Member } = { count: nine };
    // @ts-expect-error the pattern matches a variant
    Enum.companion<Shape>().impl(() => circles);
    // @ts-expect-error the pattern matches a variant
    Enum.companion<Shape>().implAssoc(() => circles);
  });
});

describe("a type that can hide no such name is accepted", () => {
  test("a pattern or a `number` signature", () => {
    const pattern: { [name: `x-${string}`]: Member } & { count: Member } = { count: nine };
    const numeric: { [index: number]: Member } & { count: Member } = { count: nine };
    const WithPattern = Val.companion<Item>()
      .implTrait(Countable, () => pattern)
      .build();
    const WithNumeric = Val.companion<Plain>()
      .impl(() => numeric)
      .build();
    expect(WithPattern.count(WithPattern.seal({ n: 1 }))).toBe(9);
    expect(WithNumeric.count(WithNumeric.seal({ n: 1 }))).toBe(9);
  });

  test("listed members, one the trait does not declare and one from a generic helper included", () => {
    const same = <T>(members: T): T => members;
    const Item = Val.companion<Item>()
      .implTrait(Countable, () => same({ count: (item: Item) => item.n, free: nine }))
      .build();
    expect(Item.count(Item.seal({ n: 3 }))).toBe(3);
  });

  test("a trait's own member under a name that another kind of companion has", () => {
    type Keyed = Trait<"IndexKeyed", {}, { keys: (self: Self) => number }>;
    const Keyed = Trait.companion<Keyed>().build();
    type Ring = Val<"IndexRing", { n: number }, Keyed>;
    const Ring = Val.companion<Ring>()
      .implTrait(Keyed, () => ({ keys: (ring) => ring.n }))
      .build();
    expect(Ring.keys(Ring.seal({ n: 2 }))).toBe(2);
  });
});
