import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Enum, Impl, Rec, Self, Trait, Val } from "../index.ts";
import type { RecordOf } from "../val.ts";
import type { ShapeFault } from "./shape-fault.ts";

type Money = Val<"Money", { yen: number }>;
type List = Val<"List", string[]>;
type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
type Named = Trait<"Named", { name: string }, { greet: (self: Self) => string }>;
type User = Val<"User", { age: number }, Named>;

type AnImpl = "a trait's shape cannot be an `Impl`; write its fields";
type ATrait = "a trait's shape cannot be a trait; write its fields";
type AVal = "a trait's shape cannot be a Val or an enum; write its fields";
type ARec = "a trait's shape cannot be a `Rec`; write its fields";
type NotRecord = "a trait's shape must be a record of fields or a primitive";
type Loose = "a trait's shape cannot be `any` or `never`; write its fields";

describe("ShapeFault", () => {
  test("a record of fields, a primitive or a union of the two has no fault", () => {
    expectTypeOf<ShapeFault<{ a: 1; kids: Rec<Money>[] }>>().toBeNever();
    expectTypeOf<ShapeFault<string>>().toBeNever();
    expectTypeOf<ShapeFault<`x${string}` & {}>>().toBeNever();
    expectTypeOf<ShapeFault<{ a: 1 } | null>>().toBeNever();
  });

  test("a type of another kind has the fault of its kind", () => {
    expectTypeOf<ShapeFault<Impl<Named>>>().toEqualTypeOf<AnImpl>();
    expectTypeOf<ShapeFault<Named>>().toEqualTypeOf<ATrait>();
    expectTypeOf<ShapeFault<Money>>().toEqualTypeOf<AVal>();
    expectTypeOf<ShapeFault<Shape>>().toEqualTypeOf<AVal>();
    expectTypeOf<ShapeFault<Rec<Money>>>().toEqualTypeOf<ARec>();
    expectTypeOf<ShapeFault<string[]>>().toEqualTypeOf<NotRecord>();
    // oxlint-disable-next-line typescript/no-explicit-any -- the case under test
    expectTypeOf<ShapeFault<any>>().toEqualTypeOf<Loose>();
    expectTypeOf<ShapeFault<never>>().toEqualTypeOf<Loose>();
  });

  test("a type of two kinds has the fault of the kind `kindOf` gives", () => {
    // A Val that declares a trait extends the trait's `Impl` too.
    expectTypeOf<ShapeFault<User>>().toEqualTypeOf<AVal>();
    expectTypeOf<ShapeFault<List>>().toEqualTypeOf<AVal>();
    expectTypeOf<ShapeFault<Money & Named>>().toEqualTypeOf<AVal>();
    expectTypeOf<ShapeFault<Named & Impl<Named>>>().toEqualTypeOf<AnImpl>();
    expectTypeOf<ShapeFault<string & Named>>().toEqualTypeOf<ATrait>();
    expectTypeOf<ShapeFault<Rec<Money> & Money>>().toEqualTypeOf<ARec>();
  });

  test("a collection intersected with an array, an `Impl` or a trait is not a record of fields", () => {
    expectTypeOf<ShapeFault<string[] & RecordOf<string, number>>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<ShapeFault<Impl<Named> & RecordOf<string, number>>>().toEqualTypeOf<NotRecord>();
    expectTypeOf<ShapeFault<Named & RecordOf<string, number>>>().toEqualTypeOf<NotRecord>();
  });

  test("a function or `undefined` has no fault, because the payload rules report it", () => {
    expectTypeOf<ShapeFault<undefined>>().toBeNever();
    expectTypeOf<ShapeFault<() => void>>().toBeNever();
  });

  test("a name that TypeScript cannot find has no fault, so it adds no error at the companion", () => {
    // @ts-expect-error the name is missing on purpose
    type Unfound = ShapeFault<Missing>;
    expectTypeOf<Unfound>().toBeNever();
  });

  test("a union has the fault of its one faulty kind", () => {
    expectTypeOf<ShapeFault<Money | { a: 1 }>>().toEqualTypeOf<AVal>();
    expectTypeOf<ShapeFault<Named | null>>().toEqualTypeOf<ATrait>();
  });

  test("a union of two faulty kinds has one fault, so an error prints its message", () => {
    expectTypeOf<ShapeFault<List | Named>>().toEqualTypeOf<NotRecord>();
  });
});
