import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Enum, Impl, Rec, Self, Tag, Trait, Val } from "../index.ts";
import type { RecordOf } from "../val.ts";
import type { SharedFault, VariantFault } from "./enum-fault.ts";

type Money = Val<"Money", { yen: number }>;
type UserId = Val<"UserId", string>;
type Named = Trait<"Named", { name: string }, { greet: (self: Self) => string }>;
type Text = Trait<"Text", string>;
type AtX = Trait<"AtX", { at: "x" }>;
type AtY = Trait<"AtY", { at: "y" }>;

type Contradiction = "the traits' shapes contradict each other; no payload holds them all";

/** What `VariantFault` gives for one variant, in an enum whose third type argument is empty. */
type FaultOf<P> = VariantFault<{ A: P }, never, "_tag", never>;

/** What `SharedFault` gives for the third type argument `X`, with `never` as the enum's traits. */
type SharedFaultOf<X> = SharedFault<X, X, never, "_tag">;

describe("VariantFault", () => {
  type AVal = "a variant's payload cannot be a Val; write its fields";
  type ARec = "a variant's payload cannot be a `Rec`; write its fields";
  type NotRecord = "a variant's payload must be a record of fields";

  test("a record of fields has no fault, with a trait or without", () => {
    expectTypeOf<FaultOf<{ a: 1; kids: Rec<Money>[] }>>().toBeNever();
    expectTypeOf<FaultOf<{ a: 1 } & Named>>().toBeNever();
    expectTypeOf<FaultOf<Named>>().toBeNever();
  });

  test("a payload of another kind has the fault of its kind", () => {
    expectTypeOf<FaultOf<Money>>().toEqualTypeOf<AVal>();
    expectTypeOf<FaultOf<Rec<Money>>>().toEqualTypeOf<ARec>();
    expectTypeOf<FaultOf<string>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<string & {}>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<string[]>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<string & { format?: "uuid" }>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<unknown>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<undefined>>().toEqualTypeOf<NotRecord>();
  });

  test("a `Tag` in the variants or in a payload is reported as misplaced", () => {
    type Misplaced = "write `Tag` in an enum's third type argument";
    expectTypeOf<FaultOf<Tag<"kind"> & { m: 1 }>>().toEqualTypeOf<Misplaced>();
    expectTypeOf<FaultOf<Tag<"kind"> & Named>>().toEqualTypeOf<Misplaced>();
    expectTypeOf<
      VariantFault<{ A: { n: 1 } } & Tag<"kind">, never, "_tag", never>
    >().toEqualTypeOf<Misplaced>();
  });

  test("a payload that is `any` or `never` has a fault of its own", () => {
    type Loose = "a variant's payload cannot be `any` or `never`; write its fields";
    // oxlint-disable-next-line typescript/no-explicit-any -- the case under test
    expectTypeOf<FaultOf<any>>().toEqualTypeOf<Loose>();
    expectTypeOf<FaultOf<never>>().toEqualTypeOf<Loose>();
  });

  test("a union of several kinds has one fault", () => {
    expectTypeOf<FaultOf<{ a: 1 } | null>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<Money | string>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<{ a: 1 } | (`x${string}` & {})>>().toEqualTypeOf<NotRecord>();
  });

  test("a payload of two kinds has the fault of the kind `kindOf` gives", () => {
    expectTypeOf<FaultOf<UserId>>().toEqualTypeOf<AVal>();
    expectTypeOf<FaultOf<Rec<Money> & Money>>().toEqualTypeOf<ARec>();
    expectTypeOf<FaultOf<Rec<string> & string>>().toEqualTypeOf<ARec>();
    expectTypeOf<FaultOf<Rec<Money> & Named>>().toEqualTypeOf<ARec>();
  });

  test("a trait or a collection intersected with a primitive or an array is not a record of fields", () => {
    expectTypeOf<FaultOf<string & Named>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<string[] & Named>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<FaultOf<string[] & RecordOf<string, number>>>().toEqualTypeOf<NotRecord>();
  });

  test("an `Impl` or a function has no fault, because the payload rules report it", () => {
    expectTypeOf<FaultOf<Impl<Text>>>().toBeNever();
    expectTypeOf<FaultOf<() => void>>().toBeNever();
  });

  test("traits whose shapes contradict each other are reported before a fault in the payload's fields", () => {
    expectTypeOf<FaultOf<{ _tag: 1 } & AtX & AtY>>().toEqualTypeOf<Contradiction>();
  });

  test("a payload cannot hold the tag, a shared field or the enum's trait", () => {
    type Tag = "the tag cannot take the name of a field the payload holds";
    expectTypeOf<FaultOf<{ _tag: string }>>().toEqualTypeOf<Tag>();
    // The trait adds `name`, which is the tag here.
    expectTypeOf<
      VariantFault<{ A: { a: 1 } & Named }, never, "name", never>
    >().toEqualTypeOf<Tag>();
    expectTypeOf<
      VariantFault<{ A: { id: string } }, never, "_tag", "id">
    >().toEqualTypeOf<"a variant cannot redeclare the shared field `id`; give the variant's field another key">();
    expectTypeOf<
      VariantFault<{ A: { a: 1 } & Named }, Named, "_tag", never>
    >().toEqualTypeOf<"a variant cannot declare a trait the enum declares">();
  });

  test("the variants need names, each one string literal that no trait member has", () => {
    expectTypeOf<
      VariantFault<Record<never, never>, never, "_tag", never>
    >().toEqualTypeOf<"an enum needs a variant">();
    expectTypeOf<
      VariantFault<Record<string, { a: 1 }>, never, "_tag", never>
    >().toEqualTypeOf<"a variant's name must be one string literal">();
    expectTypeOf<
      VariantFault<{ greet: { a: 1 } }, Named, "_tag", never>
    >().toEqualTypeOf<"a trait member cannot take a variant's name">();
  });
});

describe("SharedFault", () => {
  type AVal = "the shared fields cannot be a Val or an enum; write its fields";
  type ARec = "the shared fields cannot be a `Rec`; write its fields";
  type NotRecord = "the shared fields must be a record of fields";

  test("a record of fields has no fault, with a trait or without", () => {
    expectTypeOf<SharedFaultOf<{ id: string; up: Rec<Money> | null }>>().toBeNever();
    expectTypeOf<SharedFaultOf<{ id: string } & Named>>().toBeNever();
    expectTypeOf<SharedFaultOf<{ id: string } & Tag<"kind">>>().toBeNever();
    expectTypeOf<SharedFaultOf<Named & Tag<"kind">>>().toBeNever();
  });

  test("shared fields of another kind have the fault of their kind", () => {
    expectTypeOf<SharedFaultOf<Money>>().toEqualTypeOf<AVal>();
    expectTypeOf<SharedFaultOf<Rec<Money>>>().toEqualTypeOf<ARec>();
    expectTypeOf<SharedFaultOf<string>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<string & {}>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<string & { format?: "uuid" }>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<undefined>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<unknown>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<string[]>>().toEqualTypeOf<NotRecord>();
  });

  test("a union is reported as a union, except for an enum", () => {
    type AUnion = "the shared fields cannot be a union";
    type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
    expectTypeOf<SharedFaultOf<{ a: 1 } | { b: 1 }>>().toEqualTypeOf<AUnion>();
    expectTypeOf<SharedFaultOf<{ a: 1 } | (`x${string}` & {})>>().toEqualTypeOf<AUnion>();
    expectTypeOf<SharedFaultOf<Money | null>>().toEqualTypeOf<AUnion>();
    expectTypeOf<SharedFaultOf<Shape>>().toEqualTypeOf<AVal>();
  });

  test("shared fields of two kinds have the fault of the kind `kindOf` gives", () => {
    expectTypeOf<SharedFaultOf<UserId>>().toEqualTypeOf<AVal>();
    expectTypeOf<SharedFaultOf<Rec<Money> & Money>>().toEqualTypeOf<ARec>();
    expectTypeOf<SharedFaultOf<Rec<string> & string>>().toEqualTypeOf<ARec>();
  });

  test("a trait or a collection intersected with a primitive or an array is not a record of fields", () => {
    expectTypeOf<SharedFaultOf<string & Named>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<string[] & Named>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<SharedFaultOf<string[] & RecordOf<string, number>>>().toEqualTypeOf<NotRecord>();
  });

  test("traits whose shapes contradict each other are reported alone", () => {
    expectTypeOf<
      SharedFault<{ _tag: 1 } & AtX & AtY, { _tag: 1 }, AtX & AtY, "_tag">
    >().toEqualTypeOf<Contradiction>();
  });

  test("the keys cannot be any string, the tag or a field of the enum's trait", () => {
    expectTypeOf<
      SharedFaultOf<Record<string, number>>
    >().toEqualTypeOf<"the shared fields cannot be keyed by any string; hold a `Val.Record` in a field">();
    expectTypeOf<
      SharedFaultOf<{ _tag: 1 }>
    >().toEqualTypeOf<"the tag cannot take the name of a shared field">();
    expectTypeOf<
      SharedFault<{ name: 1 } & Named, { name: string }, Named, "_tag">
    >().toEqualTypeOf<"the shared fields cannot redeclare the trait's field `name`; the trait already adds it">();
  });

  test("a trait member cannot be named `match`", () => {
    type Matching = Trait<"Matching", { a: 1 }, { match: (self: Self) => string }>;
    expectTypeOf<
      SharedFault<Matching, { a: 1 }, Matching, "_tag">
    >().toEqualTypeOf<"a trait member cannot take the name `match`">();
  });
});
