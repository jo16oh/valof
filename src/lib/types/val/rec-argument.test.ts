import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Enum, Impl, Trait, Val } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { RecArgument } from "./rec-argument.ts";

type Money = Val<"Money", { yen: number }>;
type Flag = Val<"Flag", boolean>;
type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
type Named = Trait<"Named", { name: string }>;
type User = Val<"User", { age: number }, Named>;

type Fault = Invalid<"a `Rec` references one Val or enum; declare an Enum">;

describe("RecArgument", () => {
  test("one Val or enum fits, beside `null` or a primitive too", () => {
    expectTypeOf<RecArgument<Money>>().toBeUnknown();
    // Unions of types with one name.
    expectTypeOf<RecArgument<Flag>>().toBeUnknown();
    expectTypeOf<RecArgument<Shape>>().toBeUnknown();
    // A Val that declares a trait extends its `Impl`.
    expectTypeOf<RecArgument<User>>().toBeUnknown();
    expectTypeOf<RecArgument<Money | null>>().toBeUnknown();
    expectTypeOf<RecArgument<string>>().toBeUnknown();
    // @ts-expect-error the brand is a union, which is reported there
    type Two = Val<"A" | "B", { n: 1 }>;
    expectTypeOf<RecArgument<Two>>().toBeUnknown();
  });

  test("two Vals, an `Impl` or a trait does not fit", () => {
    expectTypeOf<RecArgument<Money | Flag>>().toEqualTypeOf<Fault>();
    expectTypeOf<RecArgument<Money | Shape>>().toEqualTypeOf<Fault>();
    // A Val may take an enum's name as its brand.
    expectTypeOf<RecArgument<Shape | Val<"Shape", { r: number }>>>().toEqualTypeOf<Fault>();
    expectTypeOf<RecArgument<Impl<Named>>>().toEqualTypeOf<Fault>();
    expectTypeOf<RecArgument<Named | null>>().toEqualTypeOf<Fault>();
  });
});
