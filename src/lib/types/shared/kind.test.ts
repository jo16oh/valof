import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Dyn, Enum, Impl, Rec, Self, Tag, Trait, Val } from "../../index.ts";
import type { Invalid, RecordOf, Refused } from "../../val.ts";
import type { kindOf } from "./kind.ts";

type UserId = Val<"UserId", string>;
type Money = Val<"Money", { yen: number }>;
type Prices = Val.Record<"Prices", { [name: string]: number }>;
type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
type Tree = Val<"Tree", { value: number; kids: Rec<Tree>[]; up: Rec<Tree> | null }>;
type Named = Trait<"Named", { name: string }, { greet: (self: Self) => string }>;
type Wire = Trait<"Wire", string>;
type User = Val<"User", { age: number }, Named>;
type Uuid = string & { format?: "uuid" };

describe("kindOf", () => {
  test("a Val or an enum, whatever it holds", () => {
    expectTypeOf<kindOf<Money>>().toEqualTypeOf<"val">();
    expectTypeOf<kindOf<Prices>>().toEqualTypeOf<"val">();
    expectTypeOf<kindOf<Shape>>().toEqualTypeOf<"val">();
    // A Val holding a primitive extends the primitive, and one declaring a trait extends its `Impl`.
    expectTypeOf<kindOf<UserId>>().toEqualTypeOf<"val">();
    expectTypeOf<kindOf<User>>().toEqualTypeOf<"val">();
    expectTypeOf<kindOf<UserId & { format?: "uuid" }>>().toEqualTypeOf<"val">();
    expectTypeOf<kindOf<Money & { x: 1 }>>().toEqualTypeOf<"val">();
    expectTypeOf<kindOf<Money & (() => void)>>().toEqualTypeOf<"val">();
  });

  test("a `Rec`, whatever it references or is intersected with", () => {
    expectTypeOf<kindOf<Rec<Money>>>().toEqualTypeOf<"rec">();
    expectTypeOf<kindOf<Rec<string>>>().toEqualTypeOf<"rec">();
    expectTypeOf<kindOf<string & Rec<Money>>>().toEqualTypeOf<"rec">();
    expectTypeOf<kindOf<Money & Rec<Money>>>().toEqualTypeOf<"rec">();
    expectTypeOf<kindOf<Rec<UserId> & { length: 5 }>>().toEqualTypeOf<"rec">();
  });

  test("a primitive, apart from one intersected with an object type", () => {
    expectTypeOf<kindOf<string>>().toEqualTypeOf<"primitive">();
    expectTypeOf<kindOf<null>>().toEqualTypeOf<"primitive">();
    expectTypeOf<kindOf<string & {}>>().toEqualTypeOf<"primitive">();
    expectTypeOf<kindOf<`x${string}` & {}>>().toEqualTypeOf<"primitive">();
    expectTypeOf<kindOf<Uuid>>().toEqualTypeOf<"tagged">();
  });

  test("a trait, an `Impl` and a record's payload", () => {
    expectTypeOf<kindOf<Named>>().toEqualTypeOf<"trait">();
    expectTypeOf<kindOf<{ name: string } & Named>>().toEqualTypeOf<"trait">();
    expectTypeOf<kindOf<Impl<Named>>>().toEqualTypeOf<"impl">();
    // `Wire`'s shape is a primitive.
    expectTypeOf<kindOf<Impl<Wire>>>().toEqualTypeOf<"impl">();
    expectTypeOf<kindOf<RecordOf<string, number>>>().toEqualTypeOf<"collection">();
  });

  test("a `Tag`, alone or intersected with an object type", () => {
    expectTypeOf<kindOf<Tag<"kind">>>().toEqualTypeOf<"tag">();
    expectTypeOf<kindOf<Tag<"kind"> & { a: 1 }>>().toEqualTypeOf<"tag">();
    expectTypeOf<kindOf<Tag<"kind"> & string[]>>().toEqualTypeOf<"array">();
    expectTypeOf<kindOf<Tag<"kind"> & (() => void)>>().toEqualTypeOf<"function">();
  });

  test("what a broken `Payload` leaves", () => {
    expectTypeOf<kindOf<Invalid<"message">>>().toEqualTypeOf<"invalid">();
    expectTypeOf<kindOf<Refused<"message">>>().toEqualTypeOf<"refused">();
  });

  test("an array, a function and any other object", () => {
    expectTypeOf<kindOf<string[]>>().toEqualTypeOf<"array">();
    expectTypeOf<kindOf<readonly [string, number]>>().toEqualTypeOf<"array">();
    expectTypeOf<kindOf<() => void>>().toEqualTypeOf<"function">();
    expectTypeOf<kindOf<{ a: 1 }>>().toEqualTypeOf<"object">();
    expectTypeOf<kindOf<{ length: number }>>().toEqualTypeOf<"object">();
    expectTypeOf<kindOf<Date>>().toEqualTypeOf<"object">();
    expectTypeOf<kindOf<Dyn<Named>>>().toEqualTypeOf<"object">();
  });

  test("what no payload holds", () => {
    expectTypeOf<kindOf<undefined>>().toEqualTypeOf<"other">();
    expectTypeOf<kindOf<symbol>>().toEqualTypeOf<"other">();
    expectTypeOf<kindOf<unknown>>().toEqualTypeOf<"unknown">();
    // oxlint-disable-next-line typescript/no-explicit-any
    expectTypeOf<kindOf<any>>().toEqualTypeOf<"any">();
    expectTypeOf<kindOf<never>>().toEqualTypeOf<"never">();
  });

  test("a union gives the kind of each member", () => {
    expectTypeOf<kindOf<UserId | null>>().toEqualTypeOf<"val" | "primitive">();
    expectTypeOf<kindOf<Rec<Tree> | null>>().toEqualTypeOf<"rec" | "primitive">();
    expectTypeOf<kindOf<Uuid | null>>().toEqualTypeOf<"tagged" | "primitive">();
    expectTypeOf<kindOf<{ a: 1 } | undefined>>().toEqualTypeOf<"object" | "other">();
    expectTypeOf<kindOf<Money | string[]>>().toEqualTypeOf<"val" | "array">();
    expectTypeOf<kindOf<User | Impl<Named>>>().toEqualTypeOf<"val" | "impl">();
  });
});
