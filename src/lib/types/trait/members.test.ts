import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Self } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { Declarable, OneMembers } from "./members.ts";

type Shape = { id: string };

/** What `Declarable` gives for a member `f` of the type `F`. */
type Member<F extends (...args: never[]) => unknown> = Declarable<Shape, { f: F }>["f"];

describe("Declarable", () => {
  test("a member that takes `Self` first and nowhere else is unchanged", () => {
    type Fit = (self: Self, sep: string) => string;
    expectTypeOf<Member<Fit>>().toEqualTypeOf<Fit>();
  });

  test("each fault of a member's signature has a message of its own", () => {
    expectTypeOf<Member<(id: string) => string>>().toEqualTypeOf<
      Invalid<"a trait member must take `Self` as its first parameter">
    >();
    expectTypeOf<Member<(self: Self, other: Self) => boolean>>().toEqualTypeOf<
      Invalid<"Self can only be a member's first parameter">
    >();
    expectTypeOf<Member<(self: Self) => Self>>().toEqualTypeOf<
      Invalid<"a trait member cannot return Self">
    >();
    expectTypeOf<Member<<T>(self: Self, value: T) => T>>().toEqualTypeOf<
      Invalid<"a trait member cannot be generic, because a box gives each member one signature">
    >();
  });

  test("each fault of a member's name has a message of its own", () => {
    type F = (self: Self) => string;
    const key: unique symbol = Symbol("key");
    expectTypeOf<Declarable<Shape, { [name: string]: F }>[string]>().toEqualTypeOf<
      Invalid<"a trait lists its members by name; write each one">
    >();
    expectTypeOf<Declarable<Shape, { [key]: F }>[typeof key]>().toEqualTypeOf<
      Invalid<"a trait member's name must be a string">
    >();
    expectTypeOf<Required<Declarable<Shape, { f?: F }>>["f"]>().toEqualTypeOf<
      Invalid<"a trait member cannot be optional; declare it required">
    >();
  });

  test("a shape that is `any` is reported under the members", () => {
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<Declarable<any, { f: (self: Self) => string }>["f"]>().toEqualTypeOf<
      Invalid<"a trait's shape cannot be `any` or `never`; write its fields">
    >();
  });
});

test("`OneMembers` reports a union of member types", () => {
  type Either = { f: (self: Self) => number } | { g: (self: Self) => string };
  expectTypeOf<OneMembers<Either, Shape>>().toEqualTypeOf<
    Invalid<"a trait's members must be one object type, not a union">
  >();
});
