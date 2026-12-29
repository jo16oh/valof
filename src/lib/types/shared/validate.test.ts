import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Rec, Val } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { Allowed, Validate } from "./validate.ts";

type ArticleId = Val<"ArticleId", string>;
type Money = Val<"Money", { cents: number }>;

/** What `Allowed` gives for a field of type `T`. */
type Field<T> = Allowed<{ f: T }, "Val"> extends { f: infer F } ? F : never;

type NotPlain = Invalid<"not a plain value">;

describe("Allowed", () => {
  test("a Val as the whole payload is reported for a Val or for a `Payload`", () => {
    expectTypeOf<Allowed<Money, "Val">>().toEqualTypeOf<
      Invalid<"a Val cannot be used as another Val's type. Define common shape using `Payload<T>`, and use it in Val's declaration.">
    >();
    expectTypeOf<Allowed<Money, "Payload">>().toEqualTypeOf<
      Invalid<"a Val cannot be used as a Payload's type. Define common shape using `Payload<T>`, and use it in Val's declaration.">
    >();
  });

  test("a record keyed by any string is reported at the root, not as a key that is no string", () => {
    expectTypeOf<Allowed<{ [key: string]: number }, "Val">[string]>().toEqualTypeOf<
      Invalid<"a record keyed by any string can hide entries; declare a `Val.Record`">
    >();
  });

  // `Primitive & {}` extends `object` too.
  test("a primitive beside an array or an object is reported at the root", () => {
    expectTypeOf<Allowed<(string & {}) | { a: string }, "Val">>().toEqualTypeOf<NotPlain>();
    expectTypeOf<Allowed<(`x${string}` & {}) | { a: string }, "Val">>().toEqualTypeOf<NotPlain>();
    expectTypeOf<Allowed<(`x${string}` & {}) | string[], "Val">>().toEqualTypeOf<NotPlain>();
  });

  test("a Val or a `Rec` shares a field with `null` alone", () => {
    type Shared = Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
    expectTypeOf<Field<(`x${string}` & {}) | Rec<ArticleId>>>().toEqualTypeOf<Shared>();
    // A Val holding a primitive also extends both `Primitive` and `object`.
    expectTypeOf<Field<ArticleId | { a: string }>>().toEqualTypeOf<Shared>();
  });

  test("a union of objects gives the message of the member that breaks a rule", () => {
    expectTypeOf<Field<{ a: 1 } | Date>>().toEqualTypeOf<NotPlain>();
  });

  test("`undefined` in an array is not reported as a tuple's", () => {
    expectTypeOf<Field<(string | undefined)[]>>().toEqualTypeOf<NotPlain[]>();
  });

  test("a primitive intersected with an object type is reported, with a key or without", () => {
    type Tagged =
      Invalid<"a primitive cannot be intersected with an object type; write the plain type">;
    type Uuid = string & { format?: "uuid" };

    expectTypeOf<Allowed<string & { format: "uuid" }, "Val">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Allowed<number & { type?: "int32" }, "Payload">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Allowed<bigint & { type?: "int64" }, "Val">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Allowed<("a" | "b") & { tag?: 1 }, "Val">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Allowed<Uuid | number, "Val">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<boolean & { tag?: 1 }>>().toEqualTypeOf<Tagged>();
    // A tag may narrow a member the primitive has.
    expectTypeOf<Allowed<string & { length: 5 }, "Val">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<true & { valueOf(): true }>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<string & { toLocaleString(): "x" }>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<"a" & { length: 1 }>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<`x${string}` & { length: 5 }>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<Uuid | null>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<Uuid | undefined>>().toEqualTypeOf<Tagged | undefined>();
    expectTypeOf<Field<Uuid | string[]>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<Uuid | null | { id: string }>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<Uuid[]>>().toEqualTypeOf<Tagged[]>();
    expectTypeOf<Field<[Uuid]>>().toEqualTypeOf<[Tagged]>();
    // A function type adds no key.
    expectTypeOf<Allowed<`x${string}` & (() => void), "Val">>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<"x" & (() => void)>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<1 & (new () => object)>>().toEqualTypeOf<Tagged>();
    // So is one on a Val holding a primitive.
    expectTypeOf<Field<ArticleId & { format?: "uuid" }>>().toEqualTypeOf<Tagged>();
    expectTypeOf<Field<(ArticleId & { length: 5 }) | null>>().toEqualTypeOf<Tagged>();
    // Beside a Val holding a primitive, the tag is still the fault reported.
    expectTypeOf<Field<ArticleId | Uuid>>().toEqualTypeOf<Tagged>();
  });

  test("a Val or a `Rec` intersected with an object type is rejected in a field", () => {
    type OnVal = Invalid<"a Val cannot be intersected with an object type; write the Val alone">;
    type OnRec =
      Invalid<"a `Rec` cannot be intersected with an object type; write the `Rec` alone">;
    expectTypeOf<Field<Money & { x: 1 }>>().toEqualTypeOf<OnVal>();
    expectTypeOf<Field<(Money & { x: 1 }) | null>>().toEqualTypeOf<OnVal | null>();
    // A function type adds no key, and no value is both.
    expectTypeOf<Field<Money & (() => void)>>().toEqualTypeOf<OnVal>();
    expectTypeOf<Field<Rec<Money> & (() => void)>>().toEqualTypeOf<OnRec>();

    expectTypeOf<Field<Rec<ArticleId> & { length: 5 }>>().toEqualTypeOf<OnRec>();
  });
});

// `any` satisfies the constraint of `Payload`, so `Payload<any>` resolves to the message.
test("`Validate` reports a payload that is `any`", () => {
  // oxlint-disable-next-line no-explicit-any -- the case under test
  expectTypeOf<Validate<any>>().toEqualTypeOf<
    Invalid<"a payload cannot be `any`; write its type">
  >();
});
