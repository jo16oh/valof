import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Rec, SeedOf, Val } from "../../index.ts";
import type { mismatched } from "./mismatched.ts";

type Optional = number | undefined;

// `true` means that the parameter is rejected, and `never` that it is accepted.
describe("mismatched", () => {
  type City = Val<"City", { name: string }>;
  type Shop = {
    readonly name: string;
    readonly home: City | undefined;
    readonly at: { readonly x: number; readonly tags: readonly string[] };
    readonly pair: readonly [number, { readonly a: 1 }];
    readonly desks: readonly { readonly label: string | undefined }[];
  };
  type With<F> = Omit<Shop, keyof F> & Readonly<F>;

  test("the payload itself, and `any` in its place or in a field", () => {
    expectTypeOf<mismatched<Shop, Shop>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<With<{ at: Shop["at"] }>, Shop>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<number, number>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<{}, SeedOf<Val<"Marker", {}>>>>().toEqualTypeOf<never>();
    type Entries = { readonly [key: string]: { readonly label: string | undefined } };
    type Labels = Val.Record<"Labels", Record<string, { label: string | undefined }>>;
    expectTypeOf<mismatched<Entries, SeedOf<Labels>>>().toEqualTypeOf<never>();
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<mismatched<any, Shop>>().toEqualTypeOf<never>();
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<mismatched<With<{ at: any }>, Shop>>().toEqualTypeOf<never>();
  });

  // A variable that fits the payload can hold any value under such a key.
  test("a key the payload lacks, at any depth", () => {
    expectTypeOf<mismatched<With<{ nick?: string }>, Shop>>().toEqualTypeOf<true>();
    expectTypeOf<mismatched<With<{ nick?: never }>, Shop>>().toEqualTypeOf<true>();
    expectTypeOf<mismatched<With<{ 0?: number }>, Shop>>().toEqualTypeOf<true>();
    expectTypeOf<mismatched<Shop | With<{ nick: string }>, Shop>>().toEqualTypeOf<true>();
    type Open = Shop & { readonly [key: string]: unknown };
    expectTypeOf<mismatched<Open, Shop>>().toEqualTypeOf<true>();
    type At = Shop["at"] & { readonly y?: number };
    expectTypeOf<mismatched<With<{ at: At }>, Shop>>().toEqualTypeOf<true>();
    type Pair = readonly [number, Readonly<{ a: 1; b?: 1 }>];
    expectTypeOf<mismatched<With<{ pair: Pair }>, Shop>>().toEqualTypeOf<true>();
    type Desks = readonly Readonly<{ label: string | undefined; note?: string }>[];
    expectTypeOf<mismatched<With<{ desks: Desks }>, Shop>>().toEqualTypeOf<true>();
    expectTypeOf<mismatched<{ readonly a: string }, string>>().toEqualTypeOf<true>();
    // `length` is a key of the `string` beside the object.
    type Beside = { readonly m: { readonly a: string } | string };
    type Length = { readonly m: Readonly<{ a: string; length?: number }> | string };
    expectTypeOf<mismatched<Length, Beside>>().toEqualTypeOf<true>();
  });

  // Through a writable key, the seal could change the object the caller passed.
  test("a writable key, at any depth", () => {
    type Name = Omit<Shop, "name"> & { name: string };
    expectTypeOf<mismatched<Name, Shop>>().toEqualTypeOf<true>();
    type At = { x: number; readonly tags: readonly string[] };
    expectTypeOf<mismatched<With<{ at: At }>, Shop>>().toEqualTypeOf<true>();
    expectTypeOf<
      mismatched<With<{ pair: readonly [number, { a: 1 }] }>, Shop>
    >().toEqualTypeOf<true>();
    type Desks = readonly { label: string | undefined }[];
    expectTypeOf<mismatched<With<{ desks: Desks }>, Shop>>().toEqualTypeOf<true>();

    type Scores = SeedOf<Val.Record<"Scores", Record<string, number>>>;
    expectTypeOf<mismatched<Record<string, number>, Scores>>().toEqualTypeOf<true>();
    // `keyof` gives `string | number` alone, so it leaves out `q`.
    type Point = { readonly n: number };
    type Points = SeedOf<Val.Record<"Points", Record<string, { n: number }>>>;
    type Named = { readonly [key: string]: Point; q?: Point };
    expectTypeOf<mismatched<Named, Points>>().toEqualTypeOf<true>();
    // Only the second member of the union has a writable key.
    type Half = readonly [{ readonly a: 1 }] | readonly [{ b: 1 }, 1];
    type Tuples = readonly [{ readonly a: 1 }] | readonly [{ readonly b: 1 }, 1];
    expectTypeOf<mismatched<Half, Tuples>>().toEqualTypeOf<true>();
  });

  test("a Val with a key added or a field's type changed", () => {
    type Town = Val<"Town", { name: string; loc: { x: number } }>;
    type Code = Val<"Code", string>;
    type House = {
      readonly town: Town;
      readonly near: readonly Town[];
      readonly code: Code | null;
    };
    type Changed<F> = Omit<House, keyof F> & Readonly<F>;
    type Writable = Town & { readonly loc: { x: number } };
    type Wider = Town & { readonly loc: { readonly z?: 1 } };

    expectTypeOf<mismatched<House, House>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<Changed<{ town: Writable }>, House>>().toEqualTypeOf<true>();
    expectTypeOf<mismatched<Changed<{ near: readonly Writable[] }>, House>>().toEqualTypeOf<true>();
    expectTypeOf<mismatched<Changed<{ town: Wider }>, House>>().toEqualTypeOf<true>();
    // The payload's member is not assignable to a narrower Val.
    type Narrower = City & { readonly name: "x" };
    expectTypeOf<mismatched<Narrower, City | { readonly a: 1 }>>().toEqualTypeOf<true>();
    type Home = (City & { readonly note?: string }) | undefined;
    expectTypeOf<mismatched<With<{ home: Home }>, Shop>>().toEqualTypeOf<true>();
    // A Val with a primitive payload is assignable to `Primitive`.
    type Noted = (Code & { readonly note?: string }) | null;
    expectTypeOf<mismatched<Changed<{ code: Noted }>, House>>().toEqualTypeOf<true>();
  });

  describe("a union", () => {
    test("a key only another member has", () => {
      type A = Readonly<{ a: 1 }>;
      type B = Readonly<{ b: 1 }>;
      type Tuples = readonly [A] | readonly [B, 1];
      expectTypeOf<mismatched<Tuples, Tuples>>().toEqualTypeOf<never>();
      type Merged = readonly [A] | readonly [Readonly<{ b: 1; a?: 1 }>, 1];
      expectTypeOf<mismatched<Merged, Tuples>>().toEqualTypeOf<true>();
      // The other tuple has no second element.
      type Uneven = readonly [A] | readonly [B, Readonly<{ c: 1 }>];
      type Longer = readonly [A] | readonly [B, Readonly<{ c: 1; d?: 1 }>];
      expectTypeOf<mismatched<Longer, Uneven>>().toEqualTypeOf<true>();
      // `number` is assignable to the type of `c` in the other member.
      type Other = readonly [Readonly<{ b: 1; c: Optional }>];
      type Pairs = readonly [A] | Other;
      type Moved = readonly [Readonly<{ a: 1; c?: number }>] | Other;
      expectTypeOf<mismatched<Pairs, Pairs>>().toEqualTypeOf<never>();
      expectTypeOf<mismatched<Moved, Pairs>>().toEqualTypeOf<true>();
    });

    test("members that overlap", () => {
      type First = readonly [Readonly<{ a: 1 | 2 }>];
      type Wide = First | readonly [Readonly<{ a: 1; c: Optional }>];
      expectTypeOf<mismatched<Wide, Wide>>().toEqualTypeOf<never>();
      // A value of the first member can hide any value under `c`.
      type Hidden = First | readonly [Readonly<{ a: 1; c?: Optional }>];
      expectTypeOf<mismatched<Hidden, Wide>>().toEqualTypeOf<true>();
      // Both members of the payload fit this one, and only one of them has `c`.
      type Both = readonly [Readonly<{ a: 1 | 2; c?: Optional }>];
      expectTypeOf<mismatched<Both, Wide>>().toEqualTypeOf<true>();
    });

    test("one member of the payload written as several", () => {
      type Side = { readonly at: "left" | "right" };
      type Split = { readonly at: "left" } | { readonly at: "right" };
      expectTypeOf<mismatched<Split, Side>>().toEqualTypeOf<never>();
      type Extra = Readonly<{ at: "left"; note?: string }> | { readonly at: "right" };
      expectTypeOf<mismatched<Extra, Side>>().toEqualTypeOf<true>();
      type Writable = { at: "left" } | { readonly at: "right" };
      expectTypeOf<mismatched<Writable, Side>>().toEqualTypeOf<true>();
      // The extra key is in an object inside the member.
      type Inside<O> = Readonly<{ k: "a"; o: O }> | Readonly<{ k: "b"; o: { readonly x: 1 } }>;
      type Holder = Readonly<{ k: "a" | "b"; o: { readonly x: 1 } }>;
      expectTypeOf<mismatched<Inside<Readonly<{ x: 1; y?: 1 }>>, Holder>>().toEqualTypeOf<true>();
      type Legs = readonly ["c", 1] | readonly ["a" | "b", 1, 1];
      type Listed = readonly ["c", 1] | readonly ["a", 1, 1] | readonly ["b", 1, 1];
      expectTypeOf<mismatched<Listed, Legs>>().toEqualTypeOf<never>();
      // A member that references itself, narrower than the payload's.
      interface Either {
        readonly v: 1 | 2;
        readonly next: Either | null;
      }
      interface One {
        readonly v: 1;
        readonly next: One | null;
      }
      expectTypeOf<mismatched<One, Either>>().toEqualTypeOf<never>();
    });

    test("a member of the parameter that mixes two of the payload's", () => {
      type A = Readonly<{ a: 1 }>;
      type C = Readonly<{ a: 1; c: 1 }>;
      type D = Readonly<{ a: 1; d: 1 }>;
      // Each element of the third tuple is in the payload, but no member has both.
      type Crossed = readonly [A, D] | readonly [C, A] | readonly [C, D];
      expectTypeOf<mismatched<Crossed, readonly [A, D] | readonly [C, A]>>().toEqualTypeOf<true>();
      // The second tuple's element is the first of the payload's longer tuple, but the lengths differ.
      type Shorter = readonly [A] | readonly [C] | readonly [C, 1];
      expectTypeOf<mismatched<Shorter, readonly [A] | readonly [C, 1]>>().toEqualTypeOf<true>();
    });
  });

  test("a tuple's elements, position by position", () => {
    type Pair = readonly [Readonly<{ a: 1 }>, Readonly<{ a: 1; b: 1 | undefined }>];
    type Swapped = readonly [Readonly<{ a: 1; b?: 1 | undefined }>, Pair[1]];
    expectTypeOf<mismatched<Pair, Pair>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<Swapped, Pair>>().toEqualTypeOf<true>();
    // Compared as one union, these two Vals of one brand would be rejected.
    type Pages = readonly [Val<"Page", { of: string }>, Val<"Page", { of: "a" }>];
    expectTypeOf<mismatched<Pages, Pages>>().toEqualTypeOf<never>();
  });

  test("deeply nested arrays, down to their elements", () => {
    type List<T> = readonly T[];
    type Deep<T> = List<List<List<List<List<T>>>>>;
    type Plain = Deep<Readonly<{ a: 1 }>>;
    expectTypeOf<mismatched<Plain, Plain>>().toEqualTypeOf<never>();
    type Extra = Deep<Readonly<{ a: 1; z?: 1 }>>;
    expectTypeOf<mismatched<Extra, Plain>>().toEqualTypeOf<true>();
  });

  test("a payload that references itself, with or without `Rec`", () => {
    type Tree = Val<"Tree", { n: number; kids: Rec<Tree>[]; up: Rec<Tree> | null }>;
    type Written = Readonly<{ n: number; kids: readonly Tree[]; up: Tree | null }>;
    expectTypeOf<mismatched<Written, SeedOf<Tree>>>().toEqualTypeOf<never>();

    interface Node {
      readonly v: 1;
      readonly next: Node | null;
      readonly kids: readonly Node[];
    }
    interface Noted {
      readonly v: 1;
      readonly next: Noted | null;
      readonly kids: readonly Noted[];
      readonly note?: string;
    }
    expectTypeOf<mismatched<Node, Node>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<Noted, Node>>().toEqualTypeOf<true>();
    // `Node` and `Noted` are assignable to each other, and only `Noted` has `note`.
    type Under<T> = { readonly v: 1; readonly next: T | null; readonly kids: readonly Node[] };
    expectTypeOf<mismatched<Under<Under<Under<Node>>>, Node>>().toEqualTypeOf<never>();
    expectTypeOf<mismatched<Under<Under<Under<Noted>>>, Node>>().toEqualTypeOf<true>();

    // `Mark` fits the payload at the root and one level down. Below that, the payload has no `z`.
    type End = readonly [{ readonly v: 1 }];
    type Mark = Readonly<{ v: 1; z: Optional; r: readonly [Mark] | End | null }>;
    type Inner = Readonly<{ v: 1; z: Optional; r: End | null }>;
    type Marked = Readonly<{ v: 1; z: Optional; r: readonly [Inner] | End | null }>;
    expectTypeOf<mismatched<Mark, Marked>>().toEqualTypeOf<true>();
  });

  test("a Val whose payload grows at each level is not opened", () => {
    interface Grow<T> {
      readonly t: T;
      readonly next: Grow<readonly T[]> | null;
    }
    type Holder = { readonly g: Val<"Growing", Grow<1>> };
    expectTypeOf<mismatched<Holder, Holder>>().toEqualTypeOf<never>();
  });
});
