import { describe, expect, expectTypeOf, test } from "vite-plus/test";

import type { LooseArity } from "./dual/index.ts";
import type { Payload, PayloadOf, Private, Rec, SeedOf, Unpatchable } from "./index.ts";
import { Enum, equals, Trait, Val, type Final, type Impl, type Self } from "./index.ts";
import { Traits } from "./keys.ts";
import type { VerdictOf as TraitVerdictOf } from "./trait.ts";
import type { ValBuilder } from "./val.ts";
// `AnyVal`, `BrandOf`, `Patch` and `Draft` are not published from the entry point.
import type {
  Patch,
  Draft,
  Allowed,
  AnyVal,
  BrandOf,
  CallBuildFirst,
  CompanionMembers,
  CheckedRecord,
  Invalid,
  RecordValue,
  Refused,
  Takes,
  Verdict,
  Wired,
} from "./val.ts";

type Ok<T> = { ok: true; value: T };
type Err = { ok: false; error: string };
type Result<T> = Ok<T> | Err;

// The verdict is a private field, so it is read through the class rather than by a key.
type VerdictOf<V> = V extends Verdict<infer X> ? X : never;

type User = Val<"app/User", { id: string; name: string; nickname: string | undefined }>;
type Age = Val<"Age", number>;
type ArticleId = Val<"ArticleId", string>;
type Tags = Val.Record<"Tags", { [key: string]: true }>;
type Grid = Val<"Grid", number[][]>;

const User = Val.companion<User>().build();
const Age = Val.companion<Age>()
  .implSeal((n: number, sealed): Result<Age> =>
    n >= 0 && Number.isInteger(n)
      ? { ok: true, value: sealed() }
      : { ok: false, error: "age must be a non-negative integer" },
  )
  .build();

describe("Val", () => {
  describe("of", () => {
    test("returns an equal value, copied", () => {
      const raw = { id: "a", name: "alice", nickname: undefined };
      const user = Val.of<User>(raw);
      expect(user).toEqual(raw);
      expect(user).not.toBe(raw);
    });

    test("can adopt an explicitly-owned payload", () => {
      const raw = { id: "a", name: "alice", nickname: undefined } as const;
      const user = Val.of.nocopy<User>(raw);
      expect(user).toBe(raw);
      expect(Object.isFrozen(raw)).toBe(true);
    });

    // Inferred from the payload alone, `V` would carry no brand.
    test("names the Val it builds", () => {
      const raw = { id: "a", name: "alice", nickname: undefined };
      // @ts-expect-error name the Val
      Val.of(raw);
      // @ts-expect-error same, without the copy
      Val.of.nocopy(raw);
      expectTypeOf<Parameters<typeof Val.of<never>>[0]>().toEqualTypeOf<
        Invalid<"name the Val: `Val.of<V>(value)`">
      >();
    });
  });

  describe("nocopy", () => {
    test("keeps every identity and freezes the adopted graph", () => {
      const tags: readonly string[] = ["one"];
      const raw = { id: "a", name: "alice", tags } as const;
      const user = Val.companion<Val<"NocopyUser", typeof raw>>().build().seal.nocopy(raw);
      expect(user).toBe(raw);
      expect(user.tags).toBe(raw.tags);
      expect(Object.isFrozen(raw)).toBe(true);
      expect(Object.isFrozen(raw.tags)).toBe(true);
    });

    test("takes a mutable payload too: the caller answers for it, as with a cast", () => {
      type NocopyUser = Val<"NocopyUser", { id: string; tags: string[]; nested: { n: number } }>;
      const NocopyUser = Val.companion<NocopyUser>().build();
      const mutable = { id: "a", tags: ["one"], nested: { n: 1 } };
      const mutableArray: {
        readonly id: string;
        readonly tags: string[];
        readonly nested: { readonly n: number };
      } = { id: "a", tags: ["one"], nested: { n: 1 } };

      expect(NocopyUser.seal.nocopy(mutable)).toBe(mutable);
      expect(NocopyUser.seal.nocopy(mutableArray)).toBe(mutableArray);
      expect(Object.isFrozen(mutable.tags)).toBe(true);
    });

    test("accepts a field that may be undefined, and tuples, readonly or not", () => {
      type WithUndefined = Val<"WithUndefined", { name: string; nickname: string | undefined }>;
      const WithUndefined = Val.companion<WithUndefined>().build();
      const undefinedSeed: SeedOf<WithUndefined> = { name: "a", nickname: undefined };

      type WithTuple = Val<"WithTuple", { pair: [string, number] }>;
      const WithTuple = Val.companion<WithTuple>().build();
      const tupleSeed: SeedOf<WithTuple> = { pair: ["a", 1] };
      const mutableTuple: { readonly pair: [string, number] } = { pair: ["a", 1] };

      WithUndefined.seal.nocopy(undefinedSeed);
      WithTuple.seal.nocopy(tupleSeed);
      WithTuple.seal.nocopy(mutableTuple);
    });

    test("accepts a fresh object literal", () => {
      type Plain = Val<"Plain", { id: string; name: string }>;
      Val.companion<Plain>().build().seal.nocopy({ id: "a", name: "alice" });
    });

    test("accepts a readonly array as the root payload", () => {
      type Names = Val<"Names", string[]>;
      const Names = Val.companion<Names>().build();
      const seed: readonly string[] = ["alice", "bob"];

      expect(Names.seal.nocopy(seed)).toBe(seed);
    });

    test("keeps a nested Val as it is", () => {
      type Address = Val<"Address", { street: string }>;
      type Customer = Val<"Customer", { address: Address }>;
      const Customer = Val.companion<Customer>().build();
      const address = Val.of<Address>({ street: "main" });
      const seed: { readonly address: Address } = { address };

      expect(Customer.seal.nocopy(seed).address).toBe(address);
    });

    test("rejects unsupported adopted graphs in development", () => {
      type Point = Val<"NocopyPoint", { x: number }>;
      const Point = Val.companion<Point>().build();
      const accessor = {};
      Object.defineProperty(accessor, "x", {
        get() {
          return 1;
        },
      });
      class Source {
        x = 1;
      }
      const cyclic: { x: number; self?: unknown } = { x: 1 };
      Object.defineProperty(cyclic, "self", { value: cyclic });

      expect(() => Point.seal.nocopy(accessor as never)).toThrow(/accessor/);
      expect(() => Point.seal.nocopy(new Source() as never)).toThrow(/plain objects/);
      expect(() => Point.seal.nocopy(cyclic as never)).toThrow(/cycle/);
      // A frozen payload throws too. `nocopy` checks it before copying it.
      expect(() => Point.seal.nocopy(Object.freeze(accessor) as never)).toThrow(/accessor/);
      expect(() => Point.seal.nocopy(Object.freeze(cyclic) as never)).toThrow(/cycle/);
    });

    test("shares the nodes it adopted with a value derived later", () => {
      type Point = Val<"NocopyShared", { x: number; tags: string[] }>;
      const Point = Val.companion<Point>().build();
      const tags = ["a"];
      const point = Point.seal.nocopy({ x: 1, tags });

      const moved = Point.patch(point, (draft) => {
        draft.x = 2;
      });
      expect(moved.tags).toBe(tags);
    });

    test("leaves a payload it rejects as it was", () => {
      type Line = Val<"NocopyRejected", { from: { x: number }; to: { x: number } }>;
      const Line = Val.companion<Line>().build();
      const from = { x: 1 };
      const to = Object.defineProperty({}, "x", { get: () => 1 }) as { x: number };

      expect(() => Line.seal.nocopy({ from, to })).toThrow(/accessor/);
      expect(Object.isFrozen(from)).toBe(false);
      // A node left marked as owned would be shared with the value rather than copied.
      expect(Line.seal({ from, to: { x: 2 } }).from).not.toBe(from);
    });

    test("copies a frozen payload once, since it cannot carry the mark that lets a node be shared", () => {
      type Point = Val<"NocopyFrozen", { x: number; tags: string[] }>;
      const Point = Val.companion<Point>().build();
      const raw = Object.freeze({ x: 1, tags: Object.freeze(["a"]) });
      const point = Point.seal.nocopy(raw);

      expect(point).not.toBe(raw);
      expect(point).toEqual(raw);
      // The copy carries the mark, so a derivation shares the nodes it leaves unchanged.
      expect(
        Point.patch(point, (d) => {
          d.x = 2;
        }).tags,
      ).toBe(point.tags);
    });

    test("freezes children stored in non-enumerable data properties", () => {
      type Point = Val<"NocopyPoint", { x: number }>;
      const Point = Val.companion<Point>().build();
      const child = { y: 2 };
      const raw = { x: 1 } as const;
      Object.defineProperty(raw, "child", { value: child });

      expect(Point.seal.nocopy(raw)).toBe(raw);
      expect(Object.isFrozen(raw)).toBe(true);
      expect(Object.isFrozen(child)).toBe(true);
    });
  });

  describe("unwrap", () => {
    test("hands back a mutable copy", () => {
      type Post = Val<"Post", { title: string; tags: string[] }>;
      const Post = Val.companion<Post>().build();
      const post = Post.seal({ title: "t", tags: ["a"] });

      const raw = Val.unwrap(post);
      expect(raw).toEqual({ title: "t", tags: ["a"] });
      expect(raw).not.toBe(post);
      expect(raw.tags).not.toBe(post.tags);

      raw.tags.push("b");
      raw.title = "changed";
      expect(post.tags).toEqual(["a"]);
      expect(post.title).toBe("t");

      expectTypeOf(raw).toEqualTypeOf<{ title: string; tags: string[] }>();
    });

    test("works on primitive and array payloads", () => {
      const ArticleId = Val.companion<ArticleId>().build();
      expect(Val.unwrap(ArticleId.seal("a1b2c3"))).toBe("a1b2c3");

      const Tags = Val.companion<Val<"Tags", string[]>>().build();
      const tags = Tags.seal(["a", "b"]);
      const raw = Val.unwrap(tags);
      expect(raw).toEqual(["a", "b"]);
      expect(raw).not.toBe(tags);
    });

    test("a nested Val comes back as data", () => {
      type Money = Val<"Money", { amount: number; currency: string }>;
      type Order = Val<"Order", { id: string; total: Money }>;
      const Money = Val.companion<Money>().build();
      const Order = Val.companion<Order>().build();
      const order = Order.seal({ id: "o", total: Money.seal({ amount: 1, currency: "JPY" }) });

      const raw = Val.unwrap(order);
      expect(raw).toEqual({ id: "o", total: { amount: 1, currency: "JPY" } });
      expectTypeOf(raw).toEqualTypeOf<{
        id: string;
        total: { amount: number; currency: string };
      }>();
    });

    test("a Val holding a primitive comes back as data beside null and in a union", () => {
      type Mode = Val<"UnwrapMode", "on" | "off">;
      type Flag = Val<"UnwrapFlag", boolean>;
      type Row = Val<
        "UnwrapRow",
        { id: ArticleId | null; mode: Mode | null; flag: Flag | undefined }
      >;
      const Row = Val.companion<Row>().build();
      const row = Row.seal({ id: Val.of<ArticleId>("a"), mode: null, flag: undefined });

      const raw = Val.unwrap(row);
      expect(raw).toEqual({ id: "a", mode: null, flag: undefined });
      expectTypeOf(raw).toEqualTypeOf<{
        id: string | null;
        mode: "on" | "off" | null;
        flag: boolean | undefined;
      }>();
      expectTypeOf<PayloadOf<Row>>().toEqualTypeOf<{
        id: string | null;
        mode: "on" | "off" | null;
        flag: boolean | undefined;
      }>();
    });

    test("a Val nested two deep comes back as data too", () => {
      type Money = Val<"Money", { amount: number; currency: string }>;
      type Line = Val<"Line", { price: Money }>;
      type Order = Val<"Order", { line: Line }>;
      expectTypeOf<PayloadOf<Order>>().toEqualTypeOf<{
        line: { price: { amount: number; currency: string } };
      }>();
    });

    test("a nested Val must pass its own seal again", () => {
      type Money = Val<"Money", { amount: number; currency: string }>;
      type Order = Val<"Order", { id: string; total: Money }>;
      const Money = Val.companion<Money>().build();
      const Order = Val.companion<Order>().build();
      const raw = Val.unwrap(
        Order.seal({ id: "o", total: Money.seal({ amount: 1, currency: "JPY" }) }),
      );

      // @ts-expect-error `total` is data now, not a Money
      Order.seal(raw);
      Order.seal({ ...raw, total: Money.seal(raw.total) });
    });
  });

  describe("payloads", () => {
    test("a primitive can be wrapped directly", () => {
      const ArticleId = Val.companion<ArticleId>().build();
      const id = ArticleId.seal("a1b2c3");
      expect(id).toBe("a1b2c3");
      expectTypeOf(id).toExtend<string>();
    });

    test("a key typed `T | undefined` is allowed, and keeps `undefined` in the value", () => {
      type Allowed = Val<
        "Allowed",
        { nickname: string | undefined; at: { x: number } | undefined }
      >;
      expectTypeOf<Allowed>().toExtend<AnyVal>();
      expectTypeOf<Allowed["nickname"]>().toEqualTypeOf<string | undefined>();

      const Allowed = Val.companion<Allowed>().build();
      const allowed = Allowed.seal({ nickname: undefined, at: undefined });
      expect(Object.keys(allowed)).toEqual(["nickname", "at"]);
      // @ts-expect-error every key is required, `undefined` or not
      Allowed.seal({ at: undefined });
    });

    // A variable whose type lists fewer entries can hold anything under the rest.
    test("a record keyed by any string is rejected, for a `Val.Record`", () => {
      type Fault = Invalid<"a record keyed by any string can hide entries; declare a `Val.Record`">;
      // @ts-expect-error a record can hide entries
      type Rows = Val<"Rows", { rows: Record<string, number> }>;
      expectTypeOf<VerdictOf<Rows>>().toEqualTypeOf<{ rows: { [x: string]: Fault } }>();
      // @ts-expect-error so can an index signature at the root
      type Root = Val<"Root", { [key: string]: number }>;
      // @ts-expect-error so can a record keyed by a pattern
      type Pattern = Val<"Pattern", { tags: Record<`t${string}`, number> }>;
      // @ts-expect-error or by a branded string
      type Branded = Val<"Branded", { by: Record<ArticleId, number> }>;
      expectTypeOf<Root>().not.toExtend<AnyVal>();
      expectTypeOf<Pattern>().not.toExtend<AnyVal>();
      expectTypeOf<Branded>().not.toExtend<AnyVal>();
      // Literal keys list every entry.
      type Fixed = Val<"Fixed", Record<"a" | "b", number>>;
      expectTypeOf<Fixed>().toExtend<AnyVal>();
    });

    // A variable typed without the key could hide any value there, and the seal would take it.
    test("an optional key is rejected, and the error names the fix", () => {
      // @ts-expect-error a key cannot be optional
      type Bad = Val<"Bad", { name: string; nickname?: string }>;
      expectTypeOf<VerdictOf<Bad>>().toEqualTypeOf<{
        name: string;
        nickname: Invalid<"a key cannot be optional; write `k: T | undefined`">;
      }>();
      // @ts-expect-error a key cannot be optional, at any depth
      type Deep = Val<"Deep", { at: { label?: string } }>;
      expectTypeOf<Deep>().not.toExtend<AnyVal>();
    });

    // `{}` takes every value but `null` and `undefined`.
    test("an empty payload takes an object, an existing value included, and nothing else", () => {
      type Marker = Val<"Marker", {}>;
      const Marker = Val.companion<Marker>().build();
      expectTypeOf(Marker.seal({})).toExtend<SeedOf<Marker>>();
      expectTypeOf<string>().not.toExtend<SeedOf<Marker>>();
      expectTypeOf<number[]>().not.toExtend<SeedOf<Marker>>();
      expectTypeOf<Promise<void>>().not.toExtend<SeedOf<Marker>>();
      // A class instance has no implicit index signature, even one with no fields.
      class Empty {}
      expectTypeOf<Map<string, number>>().not.toExtend<SeedOf<Marker>>();
      expectTypeOf<Empty>().not.toExtend<SeedOf<Marker>>();
    });

    test("so does an empty object nested in a payload", () => {
      type Tagged = Val<"Tagged", { meta: {}; list: {}[] }>;
      expectTypeOf<{ meta: string; list: [] }>().not.toExtend<SeedOf<Tagged>>();
      expectTypeOf<{ meta: {}; list: string[] }>().not.toExtend<SeedOf<Tagged>>();
      type Pair = Val<"Pair", [{}, number]>;
      expectTypeOf<[string, number]>().not.toExtend<SeedOf<Pair>>();
    });

    // Production stores what it is given, so a nested instance would keep its class.
    test("an empty object nested in a payload rejects a class instance", () => {
      class Point {
        x = 1;
      }
      class Blank {}
      type Meta = Val<"Meta", { meta: {}; any: object; list: object[] }>;
      const Meta = Val.companion<Meta>().build();
      const m = Meta.seal({ meta: {}, any: {}, list: [{}] });
      expectTypeOf({ meta: m.meta, any: m.any, list: m.list }).toExtend<SeedOf<Meta>>();
      expectTypeOf<{ meta: Point; any: {}; list: [] }>().not.toExtend<SeedOf<Meta>>();
      expectTypeOf<{ meta: {}; any: Blank; list: [] }>().not.toExtend<SeedOf<Meta>>();
      expectTypeOf<{ meta: {}; any: {}; list: Map<string, number>[] }>().not.toExtend<
        SeedOf<Meta>
      >();
    });

    test("Vals, arrays, objects and primitives are allowed", () => {
      expectTypeOf<Val<"A", string>>().toExtend<AnyVal>();
      // A key named after a member of `Object.prototype` is a field like any other.
      expectTypeOf<Val<"P", { toString: string; t: { valueOf: number } }>>().toExtend<AnyVal>();
      expectTypeOf<Val<"C", string[]>>().toExtend<AnyVal>();
      expectTypeOf<Val<"E", { at: Val<"A", string>; n: number | null }>>().toExtend<AnyVal>();
    });

    test("a field may hold null or a primitive beside an array, a tuple or a Val", () => {
      type Node = Val<"Node", { value: number; next: Rec<Node> | null }>;
      const Node = Val.companion<Node>().build();
      const list = Node.seal({ value: 1, next: Node.seal({ value: 2, next: null }) });
      expectTypeOf(list.next).toEqualTypeOf<Node | null>();
      expectTypeOf(Val.unwrap(list).next).toEqualTypeOf<PayloadOf<Node> | null>();

      type Loose = Val<
        "Loose",
        {
          tags: string[] | null;
          at: [number, number] | null;
          names: string | string[];
        }
      >;
      expectTypeOf<SeedOf<Loose>>().toEqualTypeOf<{
        readonly tags: readonly string[] | null;
        readonly at: readonly [number, number] | null;
        readonly names: string | readonly string[];
      }>();
    });

    test("a tuple element no value fits is rejected", () => {
      // @ts-expect-error no value fits a tuple element
      type Clash = Val<"Clash", { pair: [string & number, string] }>;
      expectTypeOf<Clash>().not.toBeNever();
    });

    test("a mixed field is rejected at the root, beside a symbol, or in an object union", () => {
      // @ts-expect-error not a plain value
      type Root = Val<"Root", string | string[]>;
      // @ts-expect-error not a plain value
      type Symbolic = Val<"Symbolic", { s: symbol | string[] }>;
      // @ts-expect-error an object payload cannot be a union
      type Either = Val<"Either", { s: { a: number } | { b: number } | null }>;
      expectTypeOf<VerdictOf<Root>>().toEqualTypeOf<Invalid<"not a plain value">>();
      expectTypeOf<VerdictOf<Symbolic>>().toEqualTypeOf<{ s: Invalid<"not a plain value"> }>();
      expectTypeOf<VerdictOf<Either>>().toEqualTypeOf<{
        s: null | Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
      }>();
    });

    test("a tuple keeps its positions, its length and its labels", () => {
      type Point = Val<"Point", string>;
      const Point = Val.companion<Point>().build();
      type Pair = Val<"Pair", { at: [Point, number] }>;
      const Pair = Val.companion<Pair>().build();

      const p = Pair.seal({ at: [Point.seal("a"), 1] });

      expectTypeOf(p.at).toEqualTypeOf<readonly [Point, number]>();
      expectTypeOf(p.at[0]).toEqualTypeOf<Point>();
      expectTypeOf(p.at.length).toEqualTypeOf<2>();
      expect(Val.unwrap(p).at).toEqual(["a", 1]);

      // @ts-expect-error the positions are not interchangeable
      Pair.seal({ at: [1, Point.seal("a")] });
    });

    test("an optional element is rejected for a union of tuples; a rest element falls back to an array", () => {
      // @ts-expect-error a tuple element cannot be optional
      type Opt = Val<"Opt", { at: [string, number?] }>;
      expectTypeOf<VerdictOf<Opt>>().toEqualTypeOf<{
        at: [string, Invalid<"a tuple element cannot be optional; declare a union of tuples">?];
      }>();
      type Either = Val<"Either", { at: [string] | [string, number] }>;
      expectTypeOf<Either>().toExtend<AnyVal>();

      // A rest element makes `length` plain `number`, which is what tells a tuple from an array,
      // so this one is read as an array. Positions are lost, nothing is unsound.
      type Rest = Val<"Rest", { at: [string, ...number[]] }>;
      expectTypeOf<SeedOf<Rest>["at"]>().toEqualTypeOf<readonly (string | number)[]>();
    });
  });

  describe("rejected payloads", () => {
    test("a Val as the whole type argument of a Val or a Payload is rejected", () => {
      type User = Val<"User", { id: string }>;
      // @ts-expect-error a Val cannot be used as another Val's type
      expectTypeOf<Val<"Admin", User>>();
      // @ts-expect-error a Val cannot be used as a Payload's type
      expectTypeOf<Payload<User>>();
    });

    test("a type parameter fits neither the payload nor the brand", () => {
      // @ts-expect-error the rules cannot check a type parameter
      type Page<T> = Val<"Page", { items: T[] }>;
      expectTypeOf<Page<string>>().toExtend<AnyVal>();

      // @ts-expect-error a Val's brand must be one string literal
      type Named<K extends string> = Val<K, string>;
      expectTypeOf<Named<"Name">>().not.toBeNever();
    });

    // `any` and `never` satisfy every constraint, so the verdict alone reports them.
    test("cannot be `any` or `never`", () => {
      type Fault = Invalid<"a payload cannot be `any` or `never`">;
      // oxlint-disable-next-line no-explicit-any -- the case under test
      expectTypeOf<VerdictOf<Val<"Loose", any>>>().toEqualTypeOf<Fault>();
      expectTypeOf<VerdictOf<Val<"Nothing", never>>>().toEqualTypeOf<Fault>();
    });

    test("`unknown` is not a plain value", () => {
      type Fault = Invalid<"`unknown` is not a plain value; write the type">;
      // @ts-expect-error `unknown` is not a plain value
      type Root = Val<"Root", unknown>;
      // @ts-expect-error `unknown` is not a plain value
      type Field = Val<"Field", { a: unknown }>;
      expectTypeOf<VerdictOf<Root>>().toEqualTypeOf<Fault>();
      expectTypeOf<VerdictOf<Field>>().toEqualTypeOf<{ a: Fault }>();
    });

    // Their symbol keys would report the key rule.
    test("a `Date` or a `Map` is not a plain value", () => {
      // @ts-expect-error not a plain value
      type Dated = Val<"Dated", { at: Date; index: Map<string, number> }>;
      expectTypeOf<VerdictOf<Dated>>().toEqualTypeOf<{
        at: Invalid<"not a plain value">;
        index: Invalid<"not a plain value">;
      }>();
    });

    // The shape type-level validators give a primitive, such as a format they check. A Val's brand
    // tells values apart, and the seal does not check the format.
    test("a primitive intersected with a tag is rejected, at the root and in a field", () => {
      type Tagged =
        Invalid<"a primitive cannot be intersected with an object type; write the plain type">;
      type Uuid = string & { format?: "uuid" };

      // @ts-expect-error a primitive cannot be intersected with an object type
      type Root = Val<"Root", Uuid>;
      expectTypeOf<VerdictOf<Root>>().toEqualTypeOf<Tagged>();
      // @ts-expect-error a primitive cannot be intersected with an object type
      type Field = Val<"Field", { id: Uuid }>;
      expectTypeOf<VerdictOf<Field>>().toEqualTypeOf<{ id: Tagged }>();

      expectTypeOf<Allowed<string & { format: "uuid" }, "Val">>().toEqualTypeOf<Tagged>();
      expectTypeOf<Allowed<number & { type?: "int32" }, "Payload">>().toEqualTypeOf<Tagged>();
      expectTypeOf<Allowed<bigint & { type?: "int64" }, "Val">>().toEqualTypeOf<Tagged>();
      expectTypeOf<Allowed<("a" | "b") & { tag?: 1 }, "Val">>().toEqualTypeOf<Tagged>();
      expectTypeOf<Allowed<Uuid | number, "Val">>().toEqualTypeOf<Tagged>();
      type Fields<T> = Allowed<{ f: T }, "Val"> extends { f: infer F } ? F : never;
      expectTypeOf<Fields<boolean & { tag?: 1 }>>().toEqualTypeOf<Tagged>();
      // A tag may narrow a member the primitive has.
      expectTypeOf<Allowed<string & { length: 5 }, "Val">>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<true & { valueOf(): true }>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<string & { toLocaleString(): "x" }>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<"a" & { length: 1 }>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<`x${string}` & { length: 5 }>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<Uuid | null>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<Uuid | undefined>>().toEqualTypeOf<Tagged | undefined>();
      expectTypeOf<Fields<Uuid | string[]>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<Uuid | null | { id: string }>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<Uuid[]>>().toEqualTypeOf<Tagged[]>();
      expectTypeOf<Fields<[Uuid]>>().toEqualTypeOf<[Tagged]>();

      // @ts-expect-error a primitive cannot be intersected with an object type
      type Variant = Enum<"Variant", { A: Uuid; B: { n: number } }>;
      // @ts-expect-error a primitive cannot be intersected with an object type
      type InVariant = Enum<"InVariant", { A: { id: Uuid }; B: { n: number } }>;
      // @ts-expect-error a primitive cannot be intersected with an object type
      type InShared = Enum<"InShared", { A: { a: number }; B: { b: number } }, { id: Uuid }>;
      // @ts-expect-error a primitive cannot be intersected with an object type
      type Shape = Trait<"Shape", Uuid>;
      // @ts-expect-error a primitive cannot be intersected with an object type
      type InShape = Trait<"InShape", { id: Uuid }>;
      expectTypeOf<[Variant, InVariant, InShared, Shape, InShape]>().not.toBeNever();
    });

    test("a tag is rejected on a Val holding a primitive and on a record's key", () => {
      type Tagged =
        Invalid<"a primitive cannot be intersected with an object type; write the plain type">;
      type Fields<T> = Allowed<{ f: T }, "Val"> extends { f: infer F } ? F : never;
      expectTypeOf<Fields<ArticleId & { format?: "uuid" }>>().toEqualTypeOf<Tagged>();
      expectTypeOf<Fields<(ArticleId & { length: 5 }) | null>>().toEqualTypeOf<Tagged>();
      // Beside a Val holding a primitive, the tag is still the fault reported.
      expectTypeOf<Fields<ArticleId | (string & { format?: "uuid" })>>().toEqualTypeOf<Tagged>();

      // @ts-expect-error a primitive cannot be intersected with an object type
      type Keyed = Val.Record<"Keyed", Record<string & { length: 5 }, number>>;
      // @ts-expect-error a primitive cannot be intersected with an object type
      type ValKeyed = Val.Record<"ValKeyed", Record<ArticleId & { format?: "uuid" }, number>>;
      expectTypeOf<[Keyed, ValKeyed]>().not.toBeNever();
    });

    test("a Val or a `Rec` intersected with an object type is rejected in a field", () => {
      type Fields<T> = Allowed<{ f: T }, "Val"> extends { f: infer F } ? F : never;
      type Amount = Val<"ExtraAmount", { cents: number }>;
      type OnVal = Invalid<"a Val cannot be intersected with an object type; write the Val alone">;
      type OnRec =
        Invalid<"a `Rec` cannot be intersected with an object type; write the `Rec` alone">;
      expectTypeOf<Fields<Amount & { x: 1 }>>().toEqualTypeOf<OnVal>();
      expectTypeOf<Fields<(Amount & { x: 1 }) | null>>().toEqualTypeOf<OnVal | null>();
      // A function type adds no key, and no value is both.
      expectTypeOf<Fields<Amount & (() => void)>>().toEqualTypeOf<OnVal>();
      expectTypeOf<Fields<Rec<Amount> & (() => void)>>().toEqualTypeOf<OnRec>();

      expectTypeOf<Fields<Rec<ArticleId> & { length: 5 }>>().toEqualTypeOf<OnRec>();
    });

    test("`string & {}` is not a tagged primitive", () => {
      type Open = Val<"Open", "a" | (string & {})>;
      expectTypeOf<PayloadOf<Open>>().toEqualTypeOf<"a" | (string & {})>();
      expectTypeOf<Val<"Prefixed", { a: `x${string}` & {} }>>().toExtend<AnyVal>();
      expectTypeOf<Val<"PrefixedRoot", `x${string}` & {}>>().toExtend<AnyVal>();
      expectTypeOf<Val<"NumericRoot", `${number}` & {}>>().toExtend<AnyVal>();
      expectTypeOf<Val<"Flags", { a: boolean & Record<never, never> }>>().toExtend<AnyVal>();
      // An object part that restates a member at the primitive's own type narrows nothing.
      type Restated = {
        a: string & { length: number };
        b: number & { toFixed(d?: number): string };
        // oxlint-disable-next-line no-wrapper-object-types
        c: string & Object;
      };
      expectTypeOf<Payload<Restated>>().toEqualTypeOf<Restated>();
    });

    test("the rule that rejected a payload is carried in the verdict", () => {
      // @ts-expect-error functions are not allowed
      type BadFn = Val<"Bad", { run: () => void }>;
      expectTypeOf<VerdictOf<BadFn>>().toEqualTypeOf<{
        run: Invalid<"functions are not allowed">;
      }>();

      // @ts-expect-error not a plain value
      type BadSymbol = Val<"Bad", symbol>;
      expectTypeOf<VerdictOf<BadSymbol>>().toEqualTypeOf<Invalid<"not a plain value">>();
    });

    test("the rules reach inside a tuple", () => {
      type Element<V> = VerdictOf<V> extends { at: [infer A, unknown] } ? A : never;

      // @ts-expect-error functions are not allowed
      type BadFn = Val<"Bad", { at: [string, () => void] }>;
      expectTypeOf<Element<BadFn>>().toEqualTypeOf<string>();
      expectTypeOf<BadFn>().not.toExtend<AnyVal>();

      // @ts-expect-error a tuple element cannot be undefined
      type BadUndefined = Val<"Bad", { at: [string | undefined, number] }>;
      expectTypeOf<Element<BadUndefined>>().toEqualTypeOf<
        Invalid<"a tuple element cannot be undefined; use null">
      >();
      expectTypeOf<BadUndefined>().not.toExtend<AnyVal>();
    });

    test("undefined in an array, or as the whole payload, is rejected", () => {
      // @ts-expect-error an array element cannot be undefined
      type InArray = Val<"InArray", { tags: (string | undefined)[] }>;
      // @ts-expect-error a payload cannot be undefined
      type Root = Val<"Root", string | undefined>;
      expectTypeOf<InArray>().not.toExtend<AnyVal>();
      expectTypeOf<Root>().not.toExtend<AnyVal>();
    });

    test("bigint is allowed, at the top, in a field, in a union and in an array", () => {
      type Nanos = Val<"Nanos", bigint>;
      type Ledger = Val<
        "Ledger",
        { wei: bigint; at: bigint | null; mixed: number | bigint; ids: bigint[] }
      >;
      expectTypeOf<Nanos | Ledger>().toExtend<AnyVal>();
      const Ledger = Val.companion<Ledger>().build();
      const ledger = Ledger.seal({ wei: 10n ** 18n, at: null, mixed: 1n, ids: [1n, 2n] });
      expect(
        equals(ledger, Ledger.seal({ wei: 10n ** 18n, at: null, mixed: 1n, ids: [1n, 2n] })),
      ).toBe(true);
      expect(
        equals(
          ledger,
          Ledger.patch(ledger, (d) => {
            d.wei = 1n;
          }),
        ),
      ).toBe(false);
      // A number and a bigint of the same value are different values.
      expect(equals(ledger, Ledger.seal({ ...Val.unwrap(ledger), mixed: 1 }))).toBe(false);
    });

    test("null is allowed inside a payload, but not at its top level", () => {
      type Nested = Val<"Nested", { value: string | null }>;
      expectTypeOf<Nested>().toExtend<AnyVal>();

      // @ts-expect-error a top-level payload cannot include null
      type Null = Val<"Null", null>;
      // @ts-expect-error a top-level payload cannot include null
      type Maybe = Val<"Maybe", string | null>;
      // @ts-expect-error a top-level payload cannot include null
      type Absent = Val<"Absent", { value: string } | null>;
      type Fault =
        Invalid<"a top-level payload cannot include null; null cannot carry a Val brand">;
      expectTypeOf<VerdictOf<Null>>().toEqualTypeOf<Fault>();
      expectTypeOf<VerdictOf<Absent>>().toEqualTypeOf<Fault>();
      expectTypeOf<Null>().not.toExtend<AnyVal>();
      expectTypeOf<Maybe>().not.toExtend<AnyVal>();
      // @ts-expect-error null cannot carry the phantom brand
      Val.companion<Null>().build();
      // @ts-expect-error the nullable branch would disappear from the branded value
      Val.companion<Maybe>().build();
    });

    test("a Val shares a field with null and undefined alone, and the message points to an Enum", () => {
      type Dollar = Val<"UnionDollar", { amount: number }>;
      type Yen = Val<"UnionYen", { amount: number }>;
      // @ts-expect-error only null and undefined can share a field with a Val
      type Order = Val<"UnionOrder", { money: Dollar | Yen }>;
      expectTypeOf<VerdictOf<Order>>().toEqualTypeOf<{
        money: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
      // @ts-expect-error only null and undefined can share a field with a Val
      type Ledger = Val<"UnionLedger", { entries: (Dollar | Yen)[] }>;
      // @ts-expect-error nor through Rec
      type Account = Val<"UnionAccount", { money: Rec<Dollar> | Rec<Yen> }>;
      // @ts-expect-error nor a Val and a plain object of its fields
      type Loose = Val<"UnionLoose", { money: Dollar | { amount: number } }>;
      expectTypeOf<VerdictOf<Loose>>().toEqualTypeOf<{
        money: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
      type Leaf = Val<"UnionLeaf", { kids: Rec<Leaf>[] }>;
      // @ts-expect-error a type that references itself is rejected too, as circular rather than with the Enum message
      type Branch = Val<"UnionBranch", { kid: Rec<Branch> | Rec<Leaf> }>;
      expectTypeOf<Ledger | Account | Branch>().not.toExtend<AnyVal>();
      type Lists = Val<
        "UnionLists",
        // @ts-expect-error nor in a union of arrays
        {
          a: Dollar[] | Yen[];
          b: [Dollar] | [Yen];
          c: Dollar[] | number[];
          d: (Dollar | null)[] | number[];
        }
      >;
      expectTypeOf<VerdictOf<Lists>>().toEqualTypeOf<{
        a: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        b: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        c: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        d: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
      // A tuple of different Vals passes, and so does an array of Vals beside null, or a union of arrays holding no Val.
      type Listed = Val<
        "UnionListed",
        { b: string[] | number[]; d: [Dollar, Yen]; e: Dollar[] | null; f: string | Dollar[] }
      >;
      expectTypeOf<Listed>().toExtend<AnyVal>();
      // @ts-expect-error an element's own fault keeps its message
      type DatedList = Val<"UnionDatedList", { a: number[] | Date[] }>;
      expectTypeOf<VerdictOf<DatedList>>().toEqualTypeOf<{
        a: number[] | Invalid<"not a plain value">[];
      }>();

      type Money = Enum<"UnionMoney", { Dollar: { amount: number }; Yen: { amount: number } }>;
      type OtherMoney = Enum<
        "UnionOtherMoney",
        { Dollar: { amount: number }; Yen: { amount: number } }
      >;
      // @ts-expect-error nor can it hold two enums
      type TwoEnums = Val<"UnionTwoEnums", { money: Money | OtherMoney }>;
      // @ts-expect-error nor an enum and a Val
      type EnumAndVal = Val<"UnionEnumAndVal", { money: Money | Dollar }>;
      // A Val may take the enum's name as its brand. Its payload holds the enum's tag, so JSON cannot
      // tell them apart either.
      type Namesake = Val<"UnionMoney", { amount: number; _tag: "Dollar" }>;
      // @ts-expect-error nor a Val with the enum's name
      type SameName = Val<"UnionSameName", { money: Money | Namesake; list: Money[] | Namesake[] }>;
      expectTypeOf<VerdictOf<SameName>>().toEqualTypeOf<{
        money: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        list: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
      expectTypeOf<TwoEnums | EnumAndVal>().not.toBeNever();

      // An enum is one type, and so is a Val whose payload is a union of primitives.
      type Flag = Val<"UnionFlag", boolean>;
      expectTypeOf<Val<"UnionPriced", { money: Money; flag: Flag }>>().toExtend<AnyVal>();
    });

    test("a Val with a primitive payload shares a field with null alone", () => {
      type Celsius = Val<"UnionCelsius", number>;
      type Fahrenheit = Val<"UnionFahrenheit", number>;
      type Flag = Val<"UnionPrimitiveFlag", boolean>;
      type Ids = Val<"UnionIds", number[]>;
      type Mode = Val<"UnionMode", "on" | "off">;
      type Reading = Val<
        "UnionReading",
        // @ts-expect-error only null and undefined can share a field with a Val
        {
          t: Celsius | Fahrenheit | null;
          u: Celsius | number;
          n: Mode | "none";
          s: Celsius | string;
          i: Ids | number[];
        }
      >;
      expectTypeOf<VerdictOf<Reading>>().toEqualTypeOf<{
        t: null | Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        u: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        n: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        s: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        i: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();

      // One Val beside null is one type.
      type Single = Val<"UnionSingle", { t: Celsius | null; f: Flag | null; m: Mode | null }>;
      expectTypeOf<Single>().toExtend<AnyVal>();
      // @ts-expect-error a payload cannot hold a Val, beside a primitive either
      type Rooted = Val<"UnionRooted", Celsius | "unknown">;
      expectTypeOf<Rooted>().not.toExtend<AnyVal>();
    });

    test("a Val or a Rec beside an object, an array or a primitive is rejected", () => {
      type Dollar = Val<"UnionPlainDollar", { amount: number }>;
      type Dated = Val<
        "UnionDated",
        // @ts-expect-error only null and undefined can share a field with a Val
        { a: Dollar | Date }
      >;
      expectTypeOf<VerdictOf<Dated>>().toEqualTypeOf<{
        a: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
      // @ts-expect-error nor with a Rec
      type Node = Val<"UnionNode", { b: Rec<Node> | { n: number }; s: Rec<Node> | string }>;
      expectTypeOf<VerdictOf<Node>>().toEqualTypeOf<{
        b: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        s: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
      type Either = Val<
        "UnionEither",
        // @ts-expect-error nor beside an array
        { a: Dollar | Dollar[] }
      >;
      expectTypeOf<VerdictOf<Either>>().toEqualTypeOf<{
        a: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
      }>();
    });

    test("objects that differ only in the Vals they hold, or in a Val and its payload, are rejected", () => {
      type Dollar = Val<"UnionHeldDollar", { amount: number }>;
      type Yen = Val<"UnionHeldYen", { amount: number }>;
      type Money = Enum<"UnionHeldMoney", { Dollar: { amount: number }; Yen: { amount: number } }>;
      // Its payload is that of `Money`'s `Dollar` variant.
      type Other = Val<"UnionHeldOther", { amount: number; _tag: "Dollar" }>;
      // Its variants differ in their keys, and `Other` holds the payload of one.
      type Coins = Enum<"UnionHeldCoins", { Dollar: { amount: number }; Yen: { yen: number } }>;
      type Held = Val<
        "UnionHeld",
        // @ts-expect-error a union cannot hold objects `equals` cannot tell apart
        {
          a: { x: Dollar } | { x: Yen };
          b: { x: Dollar }[] | { x: Yen }[];
          c: Record<string, Dollar>[] | Record<string, Yen>[];
          d: { x: Dollar } | { x: { amount: number } };
          e: { x: Money } | { x: Other };
          f: { x: Money }[] | { x: Other }[];
          g: { x: Dollar } | { x: { amount: number; memo?: string } };
          h: { x: Coins } | { x: Other };
          i: { x: Dollar; n?: number } | { x: Yen; n?: string };
          j: { x: Dollar; l: number[] } | { x: Yen; l: string[] };
        }
      >;
      expectTypeOf<VerdictOf<Held>>().toEqualTypeOf<{
        a: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        b: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        c: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        d: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        e: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        f: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        g: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        h: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        i: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        j: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
      }>();
      // @ts-expect-error a union cannot hold objects `equals` cannot tell apart, as a whole payload too
      type Rooted = Val<"UnionHeldRoot", { x: Dollar } | { x: Yen }>;
      expectTypeOf<VerdictOf<Rooted>>().toEqualTypeOf<
        Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">
      >();
      // Objects `equals` tells apart get the `patch` message, and arrays of them pass, even where one
      // holds every field of the other.
      type Apart = Val<
        "UnionApart",
        // @ts-expect-error an object payload cannot be a union
        {
          a: { x: Dollar } | { y: Yen };
          b: { x: Dollar; y: number } | { x: Yen };
          c: { x: Dollar } | { x: Money };
          d: { x: Dollar; k: "a" } | { x: Yen; k: "b" };
          e: { x: Dollar; l: [number] } | { x: Yen; l: [string] };
        }
      >;
      expectTypeOf<VerdictOf<Apart>>().toEqualTypeOf<{
        a: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
        b: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
        c: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
        d: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
        e: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
      }>();
      type Arrays = Val<
        "UnionArrays",
        {
          a: { x: Dollar }[] | { y: Yen }[];
          b: { x: Dollar; y: number }[] | { x: Yen }[];
          c: { x: Dollar }[] | { x: Money }[];
        }
      >;
      expectTypeOf<Arrays>().toExtend<AnyVal>();
    });

    test("a Val shares a field with null alone in an enum's variants and shared fields, a trait's shape and an optional key", () => {
      type Dollar = Val<"UnionElsewhereDollar", { amount: number }>;
      type Yen = Val<"UnionElsewhereYen", { amount: number }>;
      type Mode = Val<"UnionElsewhereMode", "on" | "off">;
      type Money = Enum<"UnionElsewhereMoney", { D: { amount: number }; Y: { amount: number } }>;
      // @ts-expect-error only null and undefined can share a field with a Val
      type Variants = Enum<"UnionVariants", { A: { m: Dollar | Yen }; B: { n: number } }>;
      type Shared = Enum<
        "UnionShared",
        { A: { a: number }; B: { b: number } },
        // @ts-expect-error only null and undefined can share a field with a Val
        { m: Dollar | string }
      >;
      // @ts-expect-error only null and undefined can share a field with a Val
      type Shape = Trait<"UnionShape", { m: Mode | "none" }>;
      // @ts-expect-error only null and undefined can share a field with a Val
      type Wallet = Val<"UnionWallet", { money: Dollar | Yen | undefined; m: Money | null }>;
      expectTypeOf<VerdictOf<Variants>>().toEqualTypeOf<
        | true
        | {
            m: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
            _tag: "A";
          }
      >();
      expectTypeOf<VerdictOf<Shared>>().toEqualTypeOf<
        | {
            a: number;
            m: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
            _tag: "A";
          }
        | {
            b: number;
            m: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
            _tag: "B";
          }
      >();
      expectTypeOf<TraitVerdictOf<Shape>>().toEqualTypeOf<{
        readonly UnionShape: {
          m: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
        };
      }>();
      expectTypeOf<VerdictOf<Wallet>>().toEqualTypeOf<{
        money:
          | Invalid<"only null and undefined can share a field with a Val; declare an Enum">
          | undefined;
        m: Money | null;
      }>();
    });

    test("two Recs count as holding a value in common, and a Rec beside anything else as not", () => {
      type Ring = Val<"UnionRing", { next: Rec<Ring>; v: number }>;
      type Loop = Val<"UnionLoop", { next: Rec<Loop>; v: number }>;
      type List = Enum<"UnionRecList", { Cons: { head: number; tail: Rec<List> }; Nil: {} }>;
      type Chain = Enum<
        "UnionRecChain",
        { Cons: { head: number; tail: Rec<Chain> }; End: { end: true } }
      >;
      type Odd = Val<
        "UnionOdd",
        // @ts-expect-error a union cannot hold objects `equals` cannot tell apart
        { a: { x: Ring } | { x: Loop }; b: { x: List } | { x: Chain } }
      >;
      expectTypeOf<VerdictOf<Odd>>().toEqualTypeOf<{
        a: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        b: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
      }>();
      type Apart = Val<
        "UnionRecApart",
        // @ts-expect-error an object payload cannot be a union
        { k: { x: Rec<Apart>; t: 1 } | { x: string; t: 1 } }
      >;
      expectTypeOf<VerdictOf<Apart>>().toEqualTypeOf<{
        k: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
      }>();
    });

    test("types that reference themselves are compared without opening their Recs", () => {
      type Tree = Val<"UnionSelfTree", { kid: Rec<Tree> | null; v: number }>;
      type Leaf = Val<"UnionSelfLeaf", { kid: Rec<Leaf> | null; v: number }>;
      type List = Enum<"UnionSelfList", { Cons: { head: number; tail: Rec<List> }; Nil: {} }>;
      type Chain = Enum<"UnionSelfChain", { Cons: { head: number; tail: Rec<Chain> }; Nil: {} }>;
      type Held = Val<
        "UnionSelfHeld",
        // @ts-expect-error a union cannot hold objects `equals` cannot tell apart
        {
          a: { x: Tree } | { x: Leaf };
          b: { x: Tree }[] | { x: Leaf }[];
          c: { x: List } | { x: Chain };
        }
      >;
      expectTypeOf<VerdictOf<Held>>().toEqualTypeOf<{
        a: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        b: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
        c: Invalid<"a union cannot hold objects `equals` cannot tell apart; declare an Enum of them">;
      }>();
    });

    test("an object union is rejected, however it is spelled", () => {
      // @ts-expect-error an object payload cannot be a union
      type Bad = Val<"Bad", { kind: "a"; a: number } | { kind: "b"; b: string }>;
      expectTypeOf<VerdictOf<Bad>>().toEqualTypeOf<
        Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">
      >();
      expectTypeOf<Bad>().not.toExtend<AnyVal>();
      // @ts-expect-error patch merges, so it cannot switch variants
      Val.companion<Bad>().build();

      type State = { kind: "a"; a: number } | { kind: "b"; b: string };
      // @ts-expect-error an object payload cannot be a union
      type ViaAlias = Val<"ViaAlias", State>;
      expectTypeOf<ViaAlias>().not.toExtend<AnyVal>();

      // @ts-expect-error an object payload cannot be a union
      type Nested = Val<"Nested", { state: State; name: string }>;
      expectTypeOf<VerdictOf<Nested>>().toEqualTypeOf<{
        state: Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">;
        name: string;
      }>();
      expectTypeOf<Nested>().not.toExtend<AnyVal>();

      // @ts-expect-error an object payload cannot be a union
      type InArray = Val<"InArray", State[]>;
      expectTypeOf<InArray>().not.toExtend<AnyVal>();

      // @ts-expect-error an object payload cannot be a union
      type InTuple = Val<"InTuple", [State, number]>;
      expectTypeOf<InTuple>().not.toExtend<AnyVal>();

      // @ts-expect-error even where one object holds every key of the other
      type Widened = Val<"Widened", { a: number } | { a: number; b: string }>;
      // @ts-expect-error even where each object is assignable to the other
      type Optional = Val<"Optional", { s: { a: number } | { a: number; b: string | undefined } }>;
      expectTypeOf<Widened | Optional>().not.toExtend<AnyVal>();
    });

    test("an array that is always empty and a field typed `undefined` stay as written", () => {
      type Written = { a: never[]; b: undefined };
      expectTypeOf<Payload<Written>>().toEqualTypeOf<Written>();
    });

    // Each is declared before the one it holds, so the checker resolves the whole chain at once.
    test("a chain of Vals in arrays of objects is not too deep", () => {
      type Org = Val<"Org", { units: { unit: Unit; order: number }[] }>;
      type Unit = Val<"Unit", { sites: { site: Site; order: number }[] }>;
      type Site = Val<"Site", { floors: { floor: Floor; order: number }[] }>;
      type Floor = Val<"Floor", { rooms: { room: Room; order: number }[] }>;
      type Room = Val<"Room", { racks: { rack: Rack; order: number }[] }>;
      type Rack = Val<"Rack", { shelves: { shelf: Shelf; order: number }[] }>;
      type Shelf = Val<"Shelf", { crates: { crate: Crate; order: number }[] }>;
      type Crate = Val<"Crate", { items: { item: string; order: number }[] }>;
      expectTypeOf<Org>().toExtend<AnyVal>();
    });

    test("a field no value fits is rejected", () => {
      type U = Val<"U", { u: number }>;
      type W = Val<"W", { w: number }>;
      // @ts-expect-error no value fits `a`
      type Never = Val<"Never", { a: never }>;
      // @ts-expect-error no value fits `a`
      type Clash = Val<"Clash", { a: string } & { a: number }>;
      // @ts-expect-error no value fits `a`
      type Both = Val<"Both", { a: U & W }>;
      // @ts-expect-error no value fits `b`
      type Deep = Val<"Deep", { m: { b: never } }>;
      // @ts-expect-error no value fits a Val holding an object intersected with a primitive
      type Hollow = Val<"Hollow", { a: U & number }>;
      expectTypeOf<VerdictOf<Hollow>>().toEqualTypeOf<{
        a: Invalid<"no value fits a Val holding an object intersected with a primitive">;
      }>();
      // @ts-expect-error same, intersected in the object that holds it
      type Merged = Val<"Merged", { m: { a: U } & { a: number } }>;
      // Reported at the type argument alone, so the constraint is read rather than the verdict.
      type Message<T> = Allowed<T, "Val">;
      expectTypeOf<Message<{ a: never } | { a: string & number }>>().toEqualTypeOf<
        Invalid<"no value fits `a`">
      >();
      expectTypeOf<Never | Clash | Both | Hollow | Merged>().not.toBeNever();
      expectTypeOf<VerdictOf<Deep>>().toEqualTypeOf<{ m: Invalid<"no value fits `b`"> }>();
    });

    test("a field named like the rejection marker is plain data", () => {
      type Note = Val<"Note", { body: { __valError: "not a rejection" } }>;
      expectTypeOf<Note>().toExtend<AnyVal>();
    });

    test("a union of primitives is not an object union", () => {
      type Ok = Val<"Ok", { tag: "a" | "b"; n: number | null; flag: boolean }>;
      expectTypeOf<Ok>().toExtend<AnyVal>();
      Val.companion<Ok>().build().seal({ tag: "a", n: null, flag: true });
    });

    test("number and symbol keys are rejected", () => {
      // @ts-expect-error keys must be strings
      expectTypeOf<Val<"Bad", Record<number, true>>>();
      // @ts-expect-error keys must be strings
      type SymbolKey = Val<"Bad", Record<symbol, string>>;
      // A symbol key with no method is not a `Date` or a `Map`.
      expectTypeOf<VerdictOf<SymbolKey>>().toEqualTypeOf<
        Invalid<"keys must be strings; a number or symbol key does not survive a JSON round trip">
      >();
      // @ts-expect-error keys must be strings
      type NumberKey = Val<"Bad", { 1: string }>;
      expectTypeOf<NumberKey>().not.toExtend<AnyVal>();
    });
  });

  describe("Payload", () => {
    test("an allowed payload is unchanged", () => {
      type Fields = {
        tags: string[];
        frozen: readonly number[];
        nickname: string | undefined;
      };
      expectTypeOf<Payload<Fields>>().toEqualTypeOf<Fields>();

      interface Profile {
        name: string;
        age: number | undefined;
      }
      expectTypeOf<Payload<Profile>>().toEqualTypeOf<Profile>();
    });

    test("a payload that breaks a rule is reported at the type argument", () => {
      // @ts-expect-error functions are not allowed, at any depth
      expectTypeOf<Payload<{ a: { b: { run: () => void } } }>>();
      // @ts-expect-error a key cannot be optional
      expectTypeOf<Payload<{ alias?: string }>>();
      // @ts-expect-error an array root is checked too
      expectTypeOf<Payload<(() => void)[]>>();
    });

    test("a Val declared with a rejected Payload is rejected, including a Payload rejected at its top level", () => {
      // @ts-expect-error functions are not allowed
      type Run = Payload<{ run: () => void }>;
      expectTypeOf<{ run: () => void }>().not.toExtend<Run>();
      // @ts-expect-error functions are not allowed
      type Job = Val<"P", Run>;
      expectTypeOf<VerdictOf<Job>>().toEqualTypeOf<{
        run: Refused<"functions are not allowed">;
      }>();
      // @ts-expect-error a top-level payload cannot include null
      type Maybe = Payload<string | null>;
      // @ts-expect-error a top-level payload cannot include null
      type Nullable = Val<"P", Maybe>;
      expectTypeOf<Nullable>().not.toExtend<AnyVal>();
    });

    test("a type parameter does not fit", () => {
      // @ts-expect-error the rules cannot check a type parameter
      type Pair<T> = Payload<{ left: T; right: T }>;
      expectTypeOf<Pair<string>>().toEqualTypeOf<{ left: string; right: string }>();
    });

    test("a payload wrapped twice is rejected with the rule's message", () => {
      // @ts-expect-error functions are not allowed
      type Twice = Val<"P", Payload<Payload<{ run: () => void }>>>;
      expectTypeOf<VerdictOf<Twice>>().toEqualTypeOf<{
        run: Invalid<"functions are not allowed">;
      }>();
    });

    test("a payload may reference the Val it belongs to", () => {
      type TreeFields = Payload<{ value: number; children: Rec<Tree>[] }>;
      type Tree = Val<"app/Tree", TreeFields>;
      expectTypeOf<Tree>().toExtend<AnyVal>();
    });
  });

  describe("the brand", () => {
    test("is one string literal", () => {
      type Fault = Invalid<"a Val's brand must be one string literal">;
      // @ts-expect-error a Val's brand must be one string literal
      type Either = Val<"Left" | "Right", { n: number }>;
      // @ts-expect-error a Val's brand must be one string literal
      type Any = Val<string, { n: number }>;
      expectTypeOf<Either | Any>().not.toBeNever();
      // `any` satisfies every constraint, so the verdict alone reports it.
      // oxlint-disable-next-line no-explicit-any -- the case under test
      expectTypeOf<VerdictOf<Val<any, { n: number }>>>().toEqualTypeOf<Fault>();
    });

    test("different brands are not assignable", () => {
      type A = Val<"A", string>;
      type B = Val<"B", string>;
      expectTypeOf<A>().not.toExtend<B>();
      expectTypeOf<A>().toExtend<string>();
      expectTypeOf<string>().not.toExtend<A>();
    });

    test("object spread drops the brand until the payload is sealed again", () => {
      const user = User.seal({ id: "a", name: "bob", nickname: undefined });
      const changed = { ...user, name: "sue" };

      expectTypeOf(changed).not.toExtend<User>();
      // @ts-expect-error spreading copies payload fields, not the nominal brand
      const unsealed: User = changed;
      expect(unsealed).toEqual(changed);

      const resealed = User.seal(changed);
      expectTypeOf(resealed).toEqualTypeOf<User>();
      expect(resealed).toEqual({ id: "a", name: "sue" });
    });

    test("nested Vals keep their brand", () => {
      type Money = Val<"Money", { amount: number; currency: string }>;
      type Order = Val<"Order", { id: string; total: Money }>;
      const Order = Val.companion<Order>().build();
      const order = Order.seal({ id: "o", total: Val.of<Money>({ amount: 1, currency: "JPY" }) });
      expectTypeOf(order.total).toEqualTypeOf<Money>();
    });

    test("an array Val is a branded ReadonlyArray", () => {
      const GridVal = Val.companion<Grid>().build();
      const g = GridVal.seal([[1]]);
      expectTypeOf(g).toExtend<readonly (readonly number[])[]>();
    });

    test("BrandOf / PayloadOf", () => {
      expectTypeOf<BrandOf<User>>().toEqualTypeOf<"app/User">();
      expectTypeOf<PayloadOf<ArticleId>>().toEqualTypeOf<string>();
      expectTypeOf<PayloadOf<User>>().toEqualTypeOf<{
        id: string;
        name: string;
        nickname: string | undefined;
      }>();
      expectTypeOf<keyof User>().toEqualTypeOf<"id" | "name" | "nickname">();
    });

    // `never` satisfies the constraint, and opening it without a guard recurses past the checker's
    // depth limit (TS2589).
    test("PayloadOf<never> resolves to never", () => {
      expectTypeOf<PayloadOf<never>>().toBeNever();
    });

    test("Patch takes a payload, not a Val", () => {
      type Fault = Invalid<"`Patch` takes a payload; write `Patch<SeedOf<V>>`">;
      expectTypeOf<Patch<User>>().toEqualTypeOf<Fault>();
      // `never` and `any` satisfy the check for a Val, and keep what they gave before it.
      expectTypeOf<Patch<never>>().toBeNever();
      // oxlint-disable-next-line no-explicit-any -- the case under test
      expectTypeOf<Patch<any>>().toEqualTypeOf<(draft: Draft<any>) => void>();
    });

    test("does not exist at runtime", () => {
      const user = User.seal({ id: "a", name: "bob", nickname: "b" });
      expect(Object.keys(user)).toEqual(["id", "name", "nickname"]);
      expect(Reflect.ownKeys(user)).toEqual(["id", "name", "nickname"]);
      expect(JSON.parse(JSON.stringify(user))).toEqual({ id: "a", name: "bob", nickname: "b" });
      expect(structuredClone(user)).toEqual({ id: "a", name: "bob", nickname: "b" });
    });
  });

  describe("recursion", () => {
    // Written plain, like any other payload: `Val` makes it readonly, and `Val.unwrap` returns the
    // mutable array the declaration wrote.
    type Tree = Val<"app/Tree", { value: number; children: Rec<Tree>[] }>;
    const Tree = Val.companion<Tree>().build();

    type Node = Val<"app/Node", { value: number; next: Rec<Node> | undefined }>;
    const Node = Val.companion<Node>().build();

    test("a type can name itself through Rec", () => {
      const leaf = Tree.seal({ value: 1, children: [] });
      const root = Tree.seal({ value: 2, children: [leaf, leaf] });

      expectTypeOf<Tree>().toExtend<AnyVal>();
      expectTypeOf(root.children[0]).toEqualTypeOf<Tree | undefined>();
      expect(root.children[0]).toBe(leaf);
      expect(Val.unwrap(root)).toEqual({
        value: 2,
        children: [
          { value: 1, children: [] },
          { value: 1, children: [] },
        ],
      });
    });

    test("an array payload can reference its own Val through Rec", () => {
      type Chain = Val<"app/Chain", Rec<Chain>[]>;
      const Chain = Val.companion<Chain>().build();
      const end = Chain.seal([]);
      const chain = Chain.seal([end, end]);

      expectTypeOf<Chain>().toExtend<AnyVal>();
      expectTypeOf(chain[0]).toEqualTypeOf<Chain | undefined>();
      expect(chain[0]).toBe(end);
      expect(Val.unwrap(chain)).toEqual([[], []]);
    });

    test("a tuple and a union of arrays open as they were declared", () => {
      type Point = Val<"app/Point", string>;
      type Pair = Val<
        "app/Pair",
        {
          at: [Point, number];
          fixed: readonly [Point, number];
          rest: [Point, ...number[]];
          either: boolean[] | number[];
        }
      >;
      expectTypeOf<PayloadOf<Pair>>().toEqualTypeOf<{
        at: [string, number];
        fixed: readonly [string, number];
        rest: [string, ...number[]];
        either: boolean[] | number[];
      }>();
    });

    test("Rec is erased from the seed and from the value", () => {
      expectTypeOf<SeedOf<Tree>>().toEqualTypeOf<{
        readonly value: number;
        readonly children: readonly Tree[];
      }>();
      expectTypeOf<SeedOf<Node>>().toEqualTypeOf<{
        readonly value: number;
        readonly next: Node | undefined;
      }>();

      const node = Node.seal({ value: 1, next: Node.seal({ value: 2, next: undefined }) });
      expect(Object.keys(node)).toEqual(["value", "next"]);
    });

    test("the payload and the mutable copy open it too", () => {
      expectTypeOf<PayloadOf<Tree>>().toEqualTypeOf<{
        value: number;
        children: PayloadOf<Tree>[];
      }>();

      const raw = Val.unwrap(
        Tree.seal({ value: 2, children: [Tree.seal({ value: 1, children: [] })] }),
      );
      raw.children.push({ value: 3, children: [] });
      expect(raw.children.map((child) => child.value)).toEqual([1, 3]);
    });

    test("a Rec inside another Val opens too", () => {
      type Forest = Val<"app/Forest", { tree: Tree }>;
      expectTypeOf<PayloadOf<Forest>["tree"]["children"]>().toEqualTypeOf<PayloadOf<Tree>[]>();
    });

    test("a readonly array in the declaration stays readonly", () => {
      type Chain = Val<"app/Chain", { links: readonly Rec<Chain>[] }>;
      expectTypeOf<PayloadOf<Chain>>().toEqualTypeOf<{ links: readonly PayloadOf<Chain>[] }>();
    });

    test("Rec reaches through a record and a nested object", () => {
      type Entries = Val.Record<"app/Entries", { [key: string]: Rec<Dir> }>;
      type Dir = Val<"app/Dir", { name: string; entries: Entries }>;
      const Entries = Val.Record.companion<Entries>().build();
      const Dir = Val.companion<Dir>().build();
      const leaf = Dir.seal({ name: "leaf", entries: Entries.fromEntries([]) });

      const entries = Entries.fromEntries([["a", leaf]]);
      expectTypeOf(entries["a"]).toEqualTypeOf<Dir | undefined>();
      expect(Dir.seal({ name: "root", entries }).entries["a"]).toBe(leaf);

      type Cell = Val<"app/Cell", { value: number; prev: { at: Rec<Cell> } | undefined }>;
      const Cell = Val.companion<Cell>().build();
      const head = Cell.seal({ value: 1, prev: undefined });
      expectTypeOf(Cell.seal({ value: 2, prev: { at: head } }).prev).toEqualTypeOf<
        { readonly at: Cell } | undefined
      >();
    });

    test("a payload key named after an array member still opens its Rec", () => {
      type Index = Val<"app/Index", { entries: Rec<Index>[]; name: string | undefined }>;
      const Index = Val.companion<Index>().build();
      const leaf = Index.seal({ entries: [], name: undefined });

      expect(Index.seal({ entries: [leaf], name: "root" }).entries[0]).toBe(leaf);
    });

    test("the companion's members take the recursive type", () => {
      const Sum = Val.companion<Tree>()
        .impl(() => ({
          total(t: Tree): number {
            return t.value + t.children.reduce((n, c) => n + Sum.total(c), 0);
          },
        }))
        .build();
      const tree = Sum.seal({ value: 1, children: [Sum.seal({ value: 2, children: [] })] });

      expect(Sum.total(tree)).toBe(3);
    });

    test("a trait a recursive type declares is checked as any other", () => {
      type Sized = Trait<"app/Sized", { value: number }, { size: (self: Self) => number }>;
      type Counted = Val<"app/Counted", { next: Rec<Counted> | undefined }, Sized>;
      const Sized = Trait.companion<Sized>().build();
      const Counted = Val.companion<Counted>()
        .implTrait(Sized, () => ({ size: (c) => c.value }))
        .build();

      expectTypeOf<Counted>().toExtend<AnyVal>();
      expect(Counted.size(Counted.seal({ value: 2, next: undefined }))).toBe(2);

      type Linked = Val<"app/Linked", { other: string; next: Rec<Linked> | undefined }, Sized>;
      expectTypeOf<SeedOf<Linked>>().toEqualTypeOf<{
        readonly other: string;
        readonly next: Linked | undefined;
        readonly value: number;
      }>();

      type Clashing = Val<
        "app/Clashing",
        { value: string; next: Rec<Clashing> | undefined },
        // @ts-expect-error a payload cannot redeclare the trait's field `value`
        Sized
      >;
      expectTypeOf<Clashing>().not.toExtend<AnyVal>();
    });

    test("a Rec in a tuple opens at its position", () => {
      type Pair = Val<"app/Pair", { pair: [Rec<Pair>, number] }>;

      expectTypeOf<SeedOf<Pair>>().toEqualTypeOf<{ readonly pair: readonly [Pair, number] }>();
    });

    test("a Rec around anything but the type being declared opens to it", () => {
      expectTypeOf<SeedOf<Val<"app/Plain", { n: Rec<number> }>>>().toEqualTypeOf<{
        readonly n: number;
      }>();
      type Other = Val<"app/Other", { n: number }>;
      expectTypeOf<SeedOf<Val<"app/Holder", { at: Rec<Other> }>>>().toEqualTypeOf<{
        readonly at: Other;
      }>();
    });

    test("a Rec is rejected as the payload itself", () => {
      type Fault =
        Invalid<"a payload cannot be a `Rec`; write its fields, and use `Rec` in one of them">;
      type Money = Val<"app/Money", { yen: number }>;
      // @ts-expect-error a payload cannot be a `Rec`
      type Alone = Val<"app/Alone", Rec<Money>>;
      // @ts-expect-error nor a primitive intersected with one
      type Mixed = Val<"app/Mixed", string & Rec<Money>>;
      // @ts-expect-error nor in a `Payload`
      type Shared = Payload<Rec<Money>>;
      expectTypeOf<[Alone, Mixed, Shared]>().not.toBeNever();
      expectTypeOf<Allowed<Rec<Money>, "Val">>().toEqualTypeOf<Fault>();
      expectTypeOf<Allowed<string & Rec<Money>, "Val">>().toEqualTypeOf<Fault>();
      expectTypeOf<Allowed<Rec<string>, "Val">>().toEqualTypeOf<Fault>();
    });

    test("a payload the rules reject is still rejected inside a recursive type", () => {
      // @ts-expect-error functions are not allowed
      type Bad = Val<"app/Bad", { run: () => void; next: Rec<Bad> | undefined }>;
      expectTypeOf<Bad>().not.toExtend<AnyVal>();
    });
  });

  describe("freezing", () => {
    test("DeepReadonly applies", () => {
      type Post = Val<"Post", { title: string; tags: string[] }>;
      const post = Val.of<Post>({ title: "t", tags: ["a"] });
      expectTypeOf(post.tags).toEqualTypeOf<readonly string[]>();
      // The type is the guarantee; in development the freeze catches a write that casts past it.
      expect(() => {
        // @ts-expect-error readonly, so it cannot be assigned
        post.title = "x";
      }).toThrow(TypeError);
      expect(() => {
        // @ts-expect-error a readonly array cannot be pushed to
        post.tags.push("b");
      }).toThrow(TypeError);
    });

    test("a payload's getter cannot leave a value half-sealed", () => {
      // Copying a payload runs its getters, so someone else's code can run mid-copy and reach
      // back into the library.
      type Note = Val<"Note", { id: string; body: { text: string } }>;
      const Note = Val.companion<Note>().build();
      const other = Note.seal({ id: "b", body: { text: "b" } });

      const note = Note.seal({
        id: "a",
        get body() {
          Val.unwrap(other);
          return { text: "a" };
        },
      });

      expect(Object.isFrozen(note)).toBe(true);
      expect(Object.isFrozen(note.body)).toBe(true);
      expect(note.body.text).toBe("a");
    });

    test("a mutable copy is not frozen", () => {
      const raw = Val.unwrap(User.seal({ id: "a", name: "bob", nickname: undefined }));
      expect(Object.isFrozen(raw)).toBe(false);
      raw.name = "sue";
      expect(raw.name).toBe("sue");
    });
  });
});

describe("the entry point", () => {
  test("does not export the constraints over any Val, enum or trait", () => {
    // @ts-expect-error the entry point does not export AnyVal
    expectTypeOf<import("./index.ts").AnyVal>();
    // @ts-expect-error the entry point does not export AnyEnum
    expectTypeOf<import("./index.ts").AnyEnum>();
    // @ts-expect-error the entry point does not export AnyTrait
    expectTypeOf<import("./index.ts").AnyTrait>();
    // @ts-expect-error nor Patch: a recipe's type is inferred
    expectTypeOf<import("./index.ts").Patch<{ id: string }>>();
    // @ts-expect-error nor Draft: a recipe goes inline in the `patch` call
    expectTypeOf<import("./index.ts").Draft<{ id: string }>>();
  });

  // A user's `.d.ts` names them through `valof/internal/*`.
  test("does not export the builder and companion types", () => {
    // @ts-expect-error the entry point does not export Companion
    expectTypeOf<import("./index.ts").Companion<never, never>>();
    // @ts-expect-error nor ValBuilder
    expectTypeOf<import("./index.ts").ValBuilder<never>>();
    // @ts-expect-error nor EnumBuilder
    expectTypeOf<import("./index.ts").EnumBuilder<never>>();
    // @ts-expect-error nor EnumCompanion
    expectTypeOf<import("./index.ts").EnumCompanion<never>>();
    // @ts-expect-error nor TraitBuilder
    expectTypeOf<import("./index.ts").TraitBuilder<never>>();
    // @ts-expect-error nor TraitCompanion
    expectTypeOf<import("./index.ts").TraitCompanion<never>>();
  });

  test("does not export what only reads a declaration back", () => {
    // @ts-expect-error the entry point does not export Members
    expectTypeOf<import("./index.ts").Members>();
    // @ts-expect-error nor NameOf
    expectTypeOf<import("./index.ts").NameOf<never>>();
    // @ts-expect-error nor SharedOf
    expectTypeOf<import("./index.ts").SharedOf<never>>();
    // @ts-expect-error nor TagOf
    expectTypeOf<import("./index.ts").TagOf<never>>();
    // @ts-expect-error nor SeedFor: `SeedOf<VariantOf<E, N>>` is a variant's seed
    expectTypeOf<import("./index.ts").SeedFor<never, never>>();
  });
});

describe("copying", () => {
  describe("owning", () => {
    type Order = Val<"Order", { id: string; total: { amount: number; currency: string } }>;
    const Order = Val.companion<Order>().build();

    test("mutating the argument afterwards does not reach the value", () => {
      const raw = { id: "a", name: "alice", nickname: undefined };
      const user = User.seal(raw);
      raw.name = "mallory";
      expect(user.name).toBe("alice");
    });

    test("the ownership mark is invisible on the value, and a spread does not carry it", () => {
      const order = Order.seal({ id: "o", total: { amount: 1, currency: "JPY" } });

      expect(Object.getPrototypeOf(order)).toBe(Object.prototype);
      expect(Object.keys(order)).toEqual(["id", "total"]);
      expect(Object.getOwnPropertySymbols(order)).toEqual([]);
      expect(JSON.parse(JSON.stringify(order))).toEqual(order);
      const spread = { ...order };
      expect(Order.seal(spread)).not.toBe(spread);
    });

    test("the copy is deep", () => {
      const total = { amount: 100, currency: "JPY" };
      const order = Order.seal({ id: "o", total });
      total.amount = 999;
      expect(order.total.amount).toBe(100);
      expect(order.total).not.toBe(total);
    });

    test("arrays are copied, not aliased", () => {
      const Grid = Val.companion<Grid>().build();
      const rows = [[1, 2], [3]];
      const grid = Grid.seal(rows);
      rows[0]![0] = 99;
      expect(grid[0]![0]).toBe(1);
      expect(grid).toEqual([[1, 2], [3]]);
    });

    test("a patch handed to `patch` is copied as well", () => {
      const total = { amount: 100, currency: "JPY" };
      const order = Order.patch(
        Order.seal({ id: "o", total: { amount: 1, currency: "JPY" } }),
        (d) => {
          d.total = total;
        },
      );
      total.amount = 999;
      expect(order.total.amount).toBe(100);
    });

    test("a `__proto__` key stays an own property", () => {
      const Tags = Val.Record.companion<Tags>().build();
      const tags = Tags.fromEntries([
        ["a", true],
        ["__proto__", true],
      ]);
      expect(Object.keys(tags)).toEqual(["a", "__proto__"]);
      expect(Object.getPrototypeOf(tags)).toBe(Object.prototype);
      expect(JSON.parse(JSON.stringify(tags))).toEqual(
        JSON.parse(JSON.stringify(Val.unwrap(tags))),
      );
      const set = Tags.set(Tags.fromEntries([]), "__proto__", true);
      expect(Object.keys(set)).toEqual(["__proto__"]);
      expect(Object.getPrototypeOf(set)).toBe(Object.prototype);
      expect(Object.keys(Tags.delete(tags, "a"))).toEqual(["__proto__"]);
    });

    test("a class instance is rejected in development", () => {
      class Point {
        x = 1;
        y = 2;
      }
      type Pt = Val<"Pt", { x: number; y: number }>;
      expect(() => Val.of<Pt>(new Point())).toThrow(TypeError);
      expect(() => Val.of<Pt>({ x: 1, y: 2 })).not.toThrow();
    });

    test("a null-prototype object is allowed, and comes back plain", () => {
      type Flags = Val<"Flags", { a: boolean }>;
      const source = Object.assign(Object.create(null) as { a: boolean }, { a: true });
      const flags = Val.of<Flags>(source);
      expect(Object.getPrototypeOf(flags)).toBe(Object.prototype);
      expect(flags.a).toBe(true);
    });

    test("the seal copies through Val.of, not by copying its argument itself", () => {
      type Point = Val<"Point", { x: number; y: number }>;
      const Point = Val.companion<Point>()
        .implSeal((p) => Val.of<Point>(p))
        .build();
      const raw = { x: 1, y: 2 };
      const p = Point.seal(raw);
      raw.x = 99;
      expect(p.x).toBe(1);
    });
  });

  describe("reuse", () => {
    type Money = Val<"Money", { amount: number; currency: string }>;
    type Line = Val<"Line", { sku: string; qty: number }>;
    type Order = Val<"Order", { id: string; note: string; total: Money; lines: Line[] }>;
    const Money = Val.companion<Money>().build();
    const Line = Val.companion<Line>().build();
    const Order = Val.companion<Order>().build();
    const order = () =>
      Order.seal({
        id: "o",
        note: "n",
        total: Money.seal({ amount: 1, currency: "JPY" }),
        lines: [Line.seal({ sku: "s", qty: 1 })],
      });

    test("`patch` keeps the subtrees it did not touch", () => {
      const before = order();
      const after = Order.patch(before, (d) => {
        d.note = "changed";
      });
      expect(after).not.toBe(before);
      expect(after.lines).toBe(before.lines);
      expect(after.lines[0]).toBe(before.lines[0]);
    });

    test("a leaf is reused too, so a nested Val keeps its identity", () => {
      // By copying time alone a leaf would not earn its record back. What a framework compares
      // is identity: without this, changing `note` would hand `total` a new one and a memoised
      // component reading it would re-render for a change it never saw.
      const before = order();
      expect(
        Order.patch(before, (d) => {
          d.note = "changed";
        }).total,
      ).toBe(before.total);
    });

    test("a subtree arriving through a patch is copied, not adopted", () => {
      const foreign = [{ sku: "s", qty: 2 }];
      const after = Order.patch(order(), (d) => {
        d.lines = foreign as unknown as readonly Line[];
      });
      foreign[0]!.qty = 999;
      expect(after.lines[0]!.qty).toBe(2);
    });

    test("two values built from one caller object do not share it", () => {
      const foreign = [Line.seal({ sku: "s", qty: 1 })];
      const a = Order.seal({
        id: "a",
        note: "n",
        total: Money.seal({ amount: 1, currency: "JPY" }),
        lines: foreign,
      });
      const b = Order.seal({
        id: "b",
        note: "n",
        total: Money.seal({ amount: 1, currency: "JPY" }),
        lines: foreign,
      });
      expect(a.lines).not.toBe(foreign);
      expect(a.lines).not.toBe(b.lines);
    });

    test("`Val.unwrap` shares nothing, including with a value built by reuse", () => {
      const derived = Order.patch(order(), (d) => {
        d.note = "changed";
      });
      const raw = Val.unwrap(derived);
      expect(raw.lines).not.toBe(derived.lines);
      expect(raw.lines[0]).not.toBe(derived.lines[0]);
      raw.lines[0]!.qty = 999;
      expect(derived.lines[0]!.qty).toBe(1);
    });

    test("an unwrapped payload is not adopted when it is sealed again", () => {
      const raw = Val.unwrap(order());
      const line = Line.seal(raw.lines[0]!);
      expect(line).not.toBe(raw.lines[0]);
      raw.lines[0]!.qty = 999;
      expect(line.qty).toBe(1);
    });

    test("a write into a reused node is caught in development", () => {
      // The reason the freeze earns its keep: without it this write would land in both values.
      const before = order();
      const after = Order.patch(before, (d) => {
        d.note = "changed";
      });
      expect(after.lines).toBe(before.lines);
      expect(() => {
        (after.lines[0] as unknown as { qty: number }).qty = 999;
      }).toThrow(TypeError);
      expect(before.lines[0]!.qty).toBe(1);
    });

    test("a patch that changes nothing gives back the value itself", () => {
      const before = order();
      expect(
        Order.patch(before, (d) => {
          d.note = "n";
        }),
      ).toBe(before);
      expect(Order.patch(before, () => {})).toBe(before);
    });

    test("`undefined` sets the field and keeps its key, and is no change where it is already set", () => {
      const user = User.seal({ id: "a", name: "bob", nickname: undefined });
      expect(
        User.patch(user, (d) => {
          d.nickname = undefined;
        }),
      ).toBe(user);
      expect(
        User.patch(User.seal({ id: "a", name: "bob", nickname: "b" }), (d) => {
          d.nickname = undefined;
        }),
      ).toStrictEqual({ id: "a", name: "bob", nickname: undefined });
    });

    test("a freshly built child counts as a change", () => {
      // It went through a constructor, so a new instance is what the caller asked for.
      const before = order();
      expect(
        Order.patch(before, (d) => {
          d.total = Money.seal({ amount: 1, currency: "JPY" });
        }),
      ).not.toBe(before);
    });

    test("a no-op still goes through a custom seal, which keeps the identity", () => {
      type Tenure = Val<"Tenure", { years: number }>;
      const seen: number[] = [];
      const Tenure = Val.companion<Tenure>()
        .implSeal((t, sealed) => {
          seen.push(t.years);
          return { ok: sealed() };
        })
        .build();
      const tenure = Tenure.seal({ years: 30 }).ok;
      seen.length = 0;

      const same = Tenure.patch(tenure, (d) => {
        d.years = 30;
      });
      expect(seen).toEqual([30]); // the seal ran: it owns the return shape
      expect(same.ok).toBe(tenure); // and the copy inside it handed the value back
    });

    test("reuse does not change what `equals` answers", () => {
      const a = order();
      const b = Order.patch(a, (d) => {
        d.note = "changed";
      });
      expect(equals(a, b)).toBe(false);
      expect(
        equals(
          b,
          Order.patch(a, (d) => {
            d.note = "changed";
          }),
        ),
      ).toBe(true);
      expect(equals(a.lines[0]!, b.lines[0]!)).toBe(true);
    });
  });
});

describe("equals", () => {
  test("compares primitive, object and array payloads deeply", () => {
    const ArticleId = Val.companion<ArticleId>().build();
    type Numbers = Val<"Numbers", number[]>;
    const Numbers = Val.companion<Numbers>().build();

    expect(equals(ArticleId.seal("a"), ArticleId.seal("a"))).toBe(true);
    expect(equals(ArticleId.seal("a"), ArticleId.seal("b"))).toBe(false);
    expect(
      equals(
        User.seal({ id: "a", name: "bob", nickname: undefined }),
        User.seal({ id: "a", name: "bob", nickname: undefined }),
      ),
    ).toBe(true);
    expect(
      equals(
        User.seal({ id: "a", name: "bob", nickname: undefined }),
        User.seal({ id: "a", name: "sue", nickname: undefined }),
      ),
    ).toBe(false);
    expect(equals(Numbers.seal([1, 2]), Numbers.seal([1, 2]))).toBe(true);
    expect(equals(Numbers.seal([1, 2]), Numbers.seal([2, 1]))).toBe(false);
    expect(equals(Numbers.seal([1, 2]), Numbers.seal([1, 2, 3]))).toBe(false);
  });

  test("is independent of key order, and reads a key holding `undefined` as absent", () => {
    type Fields = Val<"Fields", { a: number | undefined; b: number | undefined }>;
    const Fields = Val.companion<Fields>().build();
    expect(equals(Fields.seal({ a: 1, b: 2 }), Fields.seal({ b: 2, a: 1 }))).toBe(true);
    // A JSON round trip drops a key holding `undefined`.
    const sent = Fields.seal({ a: 1, b: undefined });
    expect(equals(sent, Fields.seal(JSON.parse(JSON.stringify(sent))))).toBe(true);
  });

  test("tells an own `__proto__` key from a different key", () => {
    type Empties = Val.Record<"Empties", { [key: string]: Record<never, never> }>;
    const Empties = Val.Record.companion<Empties>().build();
    const proto = Empties.fromEntries([["__proto__", {}]]);
    expect(equals(proto, Empties.fromEntries([["a", {}]]))).toBe(false);
  });

  // Compared as payloads, because the types keep most of these pairs apart.
  test.each<[string, unknown, unknown]>([
    ["an object and an array", {}, []],
    ["a number and NaN", 1, Number.NaN],
    ["null and an object", { v: null }, { v: {} }],
    ["an object and one with a further key", { a: 1 }, { a: 1, b: 2 }],
  ])("tells %s apart in either order", (_, a, b) => {
    expect(equals(a as never, b as never)).toBe(false);
    expect(equals(b as never, a as never)).toBe(false);
  });

  test("treats NaN as equal to NaN, and -0 as equal to 0", () => {
    type NumberValue = Val<"NumberValue", number>;
    const NumberValue = Val.companion<NumberValue>().build();
    expect(equals(NumberValue.seal(Number.NaN), NumberValue.seal(Number.NaN))).toBe(true);
    expect(equals(NumberValue.seal(-0), NumberValue.seal(0))).toBe(true);
  });

  test("compares nested Vals structurally", () => {
    type Order = Val<"Order", { owner: User; lines: number[] }>;
    const Order = Val.companion<Order>().build();
    const a = Order.seal({
      owner: User.seal({ id: "a", name: "bob", nickname: undefined }),
      lines: [1, 2],
    });
    const b = Order.seal({
      owner: User.seal({ id: "a", name: "bob", nickname: undefined }),
      lines: [1, 2],
    });
    expect(equals(a, b)).toBe(true);
  });

  test("infers the Val type from the first argument", () => {
    type Account = Val<"Account", { id: string }>;
    const Account = Val.companion<Account>().build();
    const user = User.seal({ id: "a", name: "bob", nickname: undefined });
    const account = Account.seal({ id: "a" });

    expect(equals(user, User.seal({ id: "a", name: "bob", nickname: undefined }))).toBe(true);
    const compare: (a: User, b: User) => boolean = equals;
    expect(compare(user, user)).toBe(true);
    // @ts-expect-error the brand differs even when the payload structure is compatible
    equals(user, Val.of<Val<"OtherUser", { id: string; name: string }>>(user));
    // @ts-expect-error the brand and payload differ
    equals(user, account);
  });
});

describe("patch", () => {
  type City = Val<"City", { name: string; zip: string | undefined }>;
  const City = Val.companion<City>().build();

  type Staff = Val.Record<"Staff", { [key: string]: { role: string } }>;
  const Staff = Val.Record.companion<Staff>().build();

  type Shop = Val<
    "Shop",
    {
      id: string;
      owner: { name: string; contact: { email: string; phone: string | undefined } };
      city: City;
      home: { x: number; y: number } | null;
      tags: string[];
      staff: Staff;
    }
  >;
  const Shop = Val.companion<Shop>().build();
  const shop = () =>
    Shop.seal({
      id: "s",
      owner: { name: "bob", contact: { email: "b@example.com", phone: "1" } },
      city: City.seal({ name: "Kyoto", zip: "600" }),
      home: null,
      tags: ["a"],
      staff: Staff.fromEntries([
        ["u1", { role: "cook" }],
        ["u2", { role: "waiter" }],
      ]),
    });

  test("assigns fields at any depth, and leaves the rest", () => {
    const before = shop();
    const after = Shop.patch(before, (s) => {
      s.id = "t";
      s.owner.contact.email = "c@example.com";
    });
    expect(after).toEqual({
      ...before,
      id: "t",
      owner: { name: "bob", contact: { email: "c@example.com", phone: "1" } },
    });
    expect(before.id).toBe("s");
  });

  test("rebuilds only the path down to a change", () => {
    const before = shop();
    const after = Shop.patch(before, (s) => {
      s.owner.contact.email = "c@example.com";
    });
    expect(after.owner).not.toBe(before.owner);
    expect(after.city).toBe(before.city);
    expect(after.tags).toBe(before.tags);
    expect(after.staff).toBe(before.staff);
  });

  test("gives back the value itself where the recipe changes nothing", () => {
    const before = shop();
    expect(Shop.patch(before, () => {})).toBe(before);
    expect(
      Shop.patch(before, (s) => {
        expect(s.owner.contact.email).toBeTypeOf("string");
      }),
    ).toBe(before);
    expect(
      Shop.patch(before, (s) => {
        s.owner.name = "bob";
        s.city = before.city;
      }),
    ).toBe(before);
  });

  test("a read inside the recipe sees an earlier assignment", () => {
    const after = Shop.patch(shop(), (s) => {
      s.owner.name = "sue";
      s.id = s.owner.name;
    });
    expect(after.id).toBe("sue");
  });

  test("checks each assignment against its field's type", () => {
    Shop.patch(shop(), (s) => {
      // @ts-expect-error `name` is a string
      s.owner.name = 1;
      // @ts-expect-error `name` cannot hold `undefined`
      s.owner.name = undefined;
      s.owner.contact.phone = undefined;
      // @ts-expect-error the payload has no `fax`
      s.owner.contact.fax = "1";
    });
  });

  test("a nested Val is no draft: assign one its own constructor or `patch` built", () => {
    const before = shop();
    const after = Shop.patch(before, (s) => {
      // The recipe reads the Val itself, not a draft of it.
      expect(s.city).toBe(before.city);
      s.city = City.patch(s.city, (c) => {
        c.name = "Osaka";
      });
    });
    expect(after.city).toEqual({ name: "Osaka", zip: "600" });
    expect(after.owner).toBe(before.owner);

    // Development freezes the Val, so the write throws too.
    expect(() =>
      Shop.patch(before, (s) => {
        // @ts-expect-error a Val is read-only, since its own seal never saw the change
        s.city.name = "Osaka";
      }),
    ).toThrow(TypeError);
    Shop.patch(before, (s) => {
      // @ts-expect-error an unsealed object is not a City
      s.city = { name: "Osaka", zip: undefined };
    });
  });

  test("an array is no draft: assign a new one", () => {
    const after = Shop.patch(shop(), (s) => {
      s.tags = [...s.tags, "b"];
    });
    expect(after.tags).toEqual(["a", "b"]);
    expect(() =>
      Shop.patch(shop(), (s) => {
        // @ts-expect-error the array is read-only, and development freezes it
        s.tags.push("b");
      }),
    ).toThrow(TypeError);
  });

  test("a field that may be null takes a whole object, and is a draft once it holds one", () => {
    const placed = Shop.patch(shop(), (s) => {
      s.home = { x: 1, y: 2 };
    });
    expect(placed.home).toEqual({ x: 1, y: 2 });
    const moved = Shop.patch(placed, (s) => {
      if (s.home) s.home.x = 3;
    });
    expect(moved.home).toEqual({ x: 3, y: 2 });
    Shop.patch(shop(), (s) => {
      // @ts-expect-error a whole object is needed where there is nothing to edit
      s.home = { x: 1 };
    });
  });

  test("a delete on a draft is a type error, since every key is required", () => {
    Shop.patch(shop(), (s) => {
      // @ts-expect-error the operand of `delete` must be optional
      delete s.owner.name;
    });
  });

  test("a spread of a draft keeps sharing what it did not change", () => {
    type Deep = Val<"Deep", { a: { b: { c: number }; d: number } }>;
    const Deep = Val.companion<Deep>().build();
    const before = Deep.seal({ a: { b: { c: 1 }, d: 2 } });
    const after = Deep.patch(before, (x) => {
      x.a = { ...x.a, d: 3 };
    });
    expect(after.a).toEqual({ b: { c: 1 }, d: 3 });
    expect(after.a.b).toBe(before.a.b);
  });

  test("a draft placed in an array stands for its node", () => {
    type Team = Val<"Team", { lead: { name: string }; members: { name: string }[] }>;
    const Team = Val.companion<Team>().build();
    const after = Team.patch(Team.seal({ lead: { name: "a" }, members: [] }), (t) => {
      t.lead.name = "b";
      t.members = [t.lead];
    });
    expect(after.members).toEqual([{ name: "b" }]);
    expect(Array.isArray(after.members)).toBe(true);
  });

  test("a draft kept past the recipe is revoked", () => {
    let kept: { id: string } | undefined;
    Shop.patch(shop(), (s) => {
      kept = s;
    });
    expect(() => kept!.id).toThrow(TypeError);

    let thrown: { id: string } | undefined;
    expect(() =>
      Shop.patch(shop(), (s) => {
        thrown = s;
        throw new RangeError("stop");
      }),
    ).toThrow(RangeError);
    expect(() => thrown!.id).toThrow(TypeError);
  });

  test("a recipe returns nothing, and runs synchronously", () => {
    // @ts-expect-error a recipe assigns to its draft and returns nothing
    Shop.patch(shop(), (s) => ({ ...s, id: "t" }));
    // @ts-expect-error a return typed `unknown` is a value too
    Shop.patch(shop(), (s): unknown => s);
    // @ts-expect-error a recipe runs synchronously
    Shop.patch(shop(), async (s) => {
      s.id = "t";
    });
  });

  test("an object under an `Unpatchable` key is read-only all the way down", () => {
    type Place = Val<
      "HeldPlace",
      { id: string; street: { no: number; geo: { x: number } }; maybe: { z: number } | null }
    >;
    const Place = Val.companion<Place>().option<Unpatchable<"street" | "maybe">>().build();
    // Not run: each would write past the draft.
    const rejected = (place: Place) => [
      // @ts-expect-error a field of the object
      Place.patch(place, (d) => void (d.street.no = 2)),
      // @ts-expect-error an object deeper in it
      Place.patch(place, (d) => void (d.street.geo.x = 2)),
      Place.patch(place, (d) => {
        // @ts-expect-error an object a union holds
        if (d.maybe !== null) d.maybe.z = 2;
      }),
    ];
    expectTypeOf(rejected).toBeFunction();
  });

  test("a recipe's parameter writes only what the draft does", () => {
    type Ticket = Val<"Ticket", { id: string; n: number }>;
    const Ticket = Val.companion<Ticket>().option<Unpatchable<"id">>().build();
    const ticket = Ticket.seal({ id: "t", n: 1 });
    // @ts-expect-error a type of its own would write the key `patch` keeps readonly
    Ticket.patch(ticket, (t: { id: string }) => {
      t.id = "u";
    });
    // @ts-expect-error the same where `patch` takes the recipe first
    Ticket.patch((t: { id: string }) => {
      t.id = "u";
    });
    // oxlint-disable-next-line no-explicit-any -- the case under test
    type Loose = any;
    // @ts-expect-error nor may it widen to `any`, whose keys the payload lacks
    Ticket.patch(ticket, (t: Loose) => {
      t.id = "u";
    });
    const typed = (t: { readonly id: string; n: number }) => {
      t.n = 2;
    };
    const fewer = (t: { n: number }) => {
      t.n = 3;
    };
    expect([typed, fewer].map((f) => Ticket.patch(ticket, f).n)).toEqual([2, 3]);
  });

  test("a recipe's parameter keeps each key as the draft has it", () => {
    type Spot = Val<"RecipeSpot", { x: number }>;
    type Card = Val<
      "RecipeCard",
      { id: string; at: Spot; tags: string[]; note: string | undefined }
    >;
    const Card = Val.companion<Card>().option<Unpatchable<"id">>().build();
    const card = Card.seal({ id: "c", at: Val.of<Spot>({ x: 1 }), tags: [], note: "n" });
    // Not run: each would write past the draft.
    const rejected = () => [
      // @ts-expect-error a nested Val is read-only in the draft
      Card.patch(card, (c: { at: { x: number } }) => {
        c.at.x = 2;
      }),
      // @ts-expect-error a required key stays required, so `delete` cannot drop it
      Card.patch(card, (c: { note?: string }) => {
        delete c.note;
      }),
      // @ts-expect-error nor optional, whatever its type
      Card.patch(card, (c: { tags?: readonly string[] }) => {
        delete c.tags;
      }),
      // @ts-expect-error each member of a union is checked
      Card.patch(card, (c: { note: string | undefined } | { id: string }) => {
        if ("id" in c) c.id = "x";
      }),
    ];
    expectTypeOf(rejected).toBeFunction();
    const both = (c: { note: string | undefined; tags: readonly string[] }) => {
      c.note = undefined;
    };
    const either = (c: { note: string | undefined } | { tags: readonly string[] }) => {
      if ("note" in c) c.note = undefined;
    };
    expect([Card.patch(card, both).note, Card.patch(card, either).note]).toEqual([
      undefined,
      undefined,
    ]);
  });

  test("a recipe's parameter may keep a key read-only, and holds at least one key of the draft", () => {
    type Memo = Val<"RecipeMemo", { id: string; note: string }>;
    const Memo = Val.companion<Memo>().option<Unpatchable<"id">>().build();
    const memo = Memo.seal({ id: "m", note: "a" });
    const reading = (_m: { readonly id: string; readonly note: string }) => {};
    Memo.patch(memo, reading);
    // oxlint-disable-next-line no-explicit-any -- a return typed `any` says nothing, so it passes
    const untyped: (m: unknown) => any = () => undefined;
    Memo.patch(memo, (m) => untyped(m));
    type Mark = Val<"RecipeMark", {}>;
    const Mark = Val.companion<Mark>().build();
    // A draft with no keys takes any parameter, since none can write.
    Mark.patch(Mark.seal({}), (_d) => {});
    // Not run: neither can reach a field.
    const rejected = () => [
      // @ts-expect-error a parameter with no key of the draft
      Memo.patch(memo, (_d: unknown) => {}),
      // @ts-expect-error `{}` holds none either
      Memo.patch(memo, (_d: {}) => {}),
    ];
    expectTypeOf(rejected).toBeFunction();
  });

  test("a plain object field holds no Val", () => {
    type Pin = Val<"Pin", { at: { x: number; y: number } }>;
    const Pin = Val.companion<Pin>().build();
    type Spot = Val<"Spot", { x: number; y: number }>;
    const spot = Val.of<Spot>({ x: 1, y: 2 });
    // @ts-expect-error a Val where the payload declares a plain object
    Pin.seal({ at: spot });
    Pin.patch(Pin.seal({ at: { x: 0, y: 0 } }), (p) => {
      // @ts-expect-error nor through a draft
      p.at = spot;
    });
    // The root takes a Val, so sealing a value again type-checks.
    Val.companion<Spot>().build().seal(spot);
  });

  test("an `Unpatchable` key is read-only in the draft, and still readable", () => {
    const Order = Val.companion<Shop>().option<Unpatchable<"id">>().build();
    const after = Order.patch(shop(), (s) => {
      s.owner.name = s.id;
      // @ts-expect-error `id` is unpatchable
      s.id = "t";
    });
    expect(after.owner.name).toBe("s");
  });

  test("goes through a custom seal, which sees the assembled payload", () => {
    type Account = Val<"Account", { id: string; balance: number }>;
    const Account = Val.companion<Account>()
      .implSeal((a, sealed): Result<Account> =>
        a.balance >= 0
          ? { ok: true, value: sealed() }
          : { ok: false, error: "balance must not be negative" },
      )
      .build();

    const acc = Val.of<Account>({ id: "a", balance: 100 });
    expect(
      Account.patch(acc, (a) => {
        a.balance = 50;
      }),
    ).toEqual({ ok: true, value: { id: "a", balance: 50 } });
    expect(
      Account.patch(acc, (a) => {
        a.balance = -1;
      }),
    ).toEqual({ ok: false, error: "balance must not be negative" });
    expectTypeOf(Account.patch(acc, () => {})).toEqualTypeOf<Result<Account>>();
  });

  test("is not offered at all on a non-object Val", () => {
    // Only an object payload has fields to assign. Everything else is rebuilt through the constructor.
    expectTypeOf(Val.companion<ArticleId>().build()).not.toHaveProperty("patch");
    expectTypeOf(Val.companion<Grid>().build()).not.toHaveProperty("patch");
    expectTypeOf(Val.companion<Val<"Pair", [number, string]>>().build()).not.toHaveProperty(
      "patch",
    );
    expectTypeOf(Val.companion<User>().build()).toHaveProperty("patch");
  });

  test("still guards at runtime, for callers without types", () => {
    const ArticleId = Val.companion<ArticleId>().build() as unknown as {
      patch: (...args: unknown[]) => unknown;
    };
    expect(() => ArticleId.patch("a1b2c3", () => {})).toThrow(/object-shaped/);
    const Grid = Val.companion<Grid>().build() as unknown as {
      patch: (...args: unknown[]) => unknown;
    };
    expect(() => Grid.patch([[1]], () => {})).toThrow(/object-shaped/);
  });

  test("routes through the seal, whatever the seal returns", () => {
    type Wrapped = Val<"Wrapped", { n: number }>;
    const plain = Val.companion<Wrapped>().build();
    const Wrapped = Val.companion<Wrapped>()
      .implSeal((w) => ({ tagged: plain.seal(w) }))
      .build();
    const out = Wrapped.patch(Val.of<Wrapped>({ n: 1 }), (w) => {
      w.n = 2;
    });
    expectTypeOf(out).toEqualTypeOf<{ tagged: Wrapped }>();
    expect(out).toEqual({ tagged: { n: 2 } });
  });

  test("sealing a subtree another value holds gives the Val a root of its own", () => {
    type Theme = Val<"Theme", { color: string; font: string }>;
    type Settings = Val<"Settings", { theme: { color: string; font: string } }>;
    const Settings = Val.companion<Settings>().build();
    const settings = Settings.seal({ theme: { color: "red", font: "serif" } });

    const Theme = Val.companion<Theme>().build();
    expect(Theme.seal(settings.theme)).not.toBe(settings.theme);
    // The subtree stays plain, so the draft still reaches into it.
    const recoloured = Settings.patch(settings, (s) => {
      s.theme.color = "blue";
    });
    expect(recoloured.theme).toEqual({ color: "blue", font: "serif" });
    // `nocopy` does the same.
    expect(Theme.seal.nocopy(settings.theme)).not.toBe(settings.theme);
  });

  describe("a derivation of your own", () => {
    type Point = Val<"Point", { x: number; y: number }>;

    test("a named function in `.impl` reaches the type's own seal", () => {
      const Point = Val.companion<Point>()
        .implSeal((p, sealed) => (p.x < 0 ? undefined : sealed()))
        // The return type is annotated because `Point` is referenced in its own initializer.
        .impl(() => ({
          moved: (p, by: { x: number; y: number }): Point | undefined =>
            Point.seal({ x: p.x + by.x, y: p.y + by.y }),
        }))
        .build();

      const point = Val.of<Point>({ x: 1, y: 2 });
      expect(Point.moved(point, { x: 2, y: 0 })).toEqual({ x: 3, y: 2 });
      expect(Point.moved(point, { x: -2, y: 0 })).toBeUndefined();
    });

    test("which is the only route for a primitive Val, since it carries no `patch`", () => {
      type UnixEpoch = Val<"UnixEpoch", number>;
      const UnixEpoch = Val.companion<UnixEpoch>()
        .implSeal((t: number, sealed) => (Number.isInteger(t) ? sealed() : undefined))
        .impl(() => ({
          plus: (t, seconds: number): UnixEpoch | undefined => UnixEpoch.seal(t + seconds),
        }))
        .build();

      const epoch = Val.of<UnixEpoch>(1_756_771_200);
      expect(UnixEpoch.plus(epoch, 60)).toBe(1_756_771_260);
      expect(UnixEpoch.plus(epoch, 60.5)).toBeUndefined();
    });
  });
});

describe("Val.Record", () => {
  type Money = Val<"RecordMoney", { amount: number }>;
  const Money = Val.companion<Money>().build();
  type Prices = Val.Record<"Prices", { [key: string]: Money }>;
  const Prices = Val.Record.companion<Prices>().build();
  const apple = Money.seal({ amount: 1 });
  const fig = Money.seal({ amount: 2 });

  test("`fromEntries` builds a record from any iterable, the later of two equal keys winning", () => {
    const prices = Prices.fromEntries([["apple", apple]]);
    expect(prices).toEqual({ apple });
    expect(prices["apple"]).toBe(apple);
    expectTypeOf(prices["apple"]).toEqualTypeOf<Money | undefined>();
    expect(Prices.fromEntries(new Map([["fig", fig]]))).toEqual({ fig });
    expect(
      Prices.fromEntries([
        ["apple", apple],
        ["apple", fig],
      ]),
    ).toEqual({ apple: fig });
    expect(Object.isFrozen(prices)).toBe(true);
  });

  // A record typed with fewer entries could hold anything under the rest.
  test("has no `seal`, and `fromEntries` takes no plain object and checks each entry's value", () => {
    expectTypeOf(Prices).not.toHaveProperty("seal");
    expect(Prices).not.toHaveProperty("seal");
    const listed: { apple: Money } = { apple };
    // @ts-expect-error a plain object can hide entries
    expect(() => Prices.fromEntries(listed)).toThrow(TypeError);
    // @ts-expect-error an unsealed object is not a Money
    Prices.fromEntries([["fig", { amount: 2 }]]);
  });

  test("`set`, `delete` and `has` derive a record, or return it where nothing changes", () => {
    const prices = Prices.fromEntries([["apple", apple]]);
    const more = Prices.set(prices, "fig", fig);
    expect(more).toEqual({ apple, fig });
    expect(Prices.set(prices, "apple", apple)).toBe(prices);
    expect(Prices.set(prices, "apple", fig)).toEqual({ apple: fig });
    expect(Prices.delete(more, "apple")).toEqual({ fig });
    expect(Prices.delete(prices, "fig")).toBe(prices);
    expect([Prices.has(more, "fig"), Prices.has(prices, "fig")]).toEqual([true, false]);
    // A key `Object.prototype` holds is no entry.
    expect(Prices.has(prices, "toString")).toBe(false);
    expect(Prices.set("fig", fig)(prices)).toEqual(more);
    // @ts-expect-error the value must be a Money
    Prices.set(prices, "fig", { amount: 2 });
  });

  test("is declared from an index signature, a `Record` or an interface", () => {
    type Stock = Val.Record<"Stock", { [name: string]: number }>;
    expectTypeOf<Val.Record<"Stock", Record<string, number>>>().toEqualTypeOf<Stock>();
    interface Counts {
      [name: string]: number;
    }
    expectTypeOf<Val.Record<"Stock", Counts>>().toEqualTypeOf<Stock>();
    // A number index adds nothing to a string one: every key is a string at run time.
    type Numbered = { [key: number]: number; [key: string]: number };
    expectTypeOf<Val.Record<"Stock", Numbered>>().toEqualTypeOf<Stock>();
    // A `string` index covers a pattern beside it.
    type Covered = { [key: string]: number; [key: `x-${string}`]: number };
    expectTypeOf<Val.Record<"Stock", Covered>>().toEqualTypeOf<Stock>();

    type Sent = Val.Record<"Sent", { [name: `x-${string}`]: string }>;
    interface Headers {
      [name: `x-${string}`]: string;
    }
    expectTypeOf<Val.Record<"Sent", Headers>>().toEqualTypeOf<Sent>();

    type Views = Val.Record<"Views", { [id: ArticleId]: number }>;
    interface ByArticle {
      [id: ArticleId]: number;
    }
    expectTypeOf<Val.Record<"Views", ByArticle>>().toEqualTypeOf<Views>();
  });

  test("takes a key that is not a literal, alone or beside another", () => {
    type Loose = Val.Record<"RecordLooseKey", Record<string & {}, number>>;
    type Pair = Val.Record<"RecordPairKey", { [key: `x-${string}` | ArticleId]: number }>;
    type Split = { [key: `x-${string}`]: number; [key: ArticleId]: number };
    expectTypeOf<Val.Record<"RecordPairKey", Split>>().toEqualTypeOf<Pair>();
    expectTypeOf<Loose | Pair>().toExtend<AnyVal>();

    type Mode = Val<"RecordKeyMode", "on" | "off">;
    // @ts-expect-error a Val lists the literals a key Val holds
    type Held = Val.Record<"RecordHeldKey", Record<Mode, number>>;
    type Partly = Val<"RecordKeyPartly", "on" | `x-${string}`>;
    // @ts-expect-error or holds beside a pattern
    type HeldBeside = Val.Record<"RecordHeldBesideKey", Record<Partly, number>>;
    // @ts-expect-error a literal that stands beside a key Val is still known in advance
    type BesideVal = Val.Record<"RecordBesideValKey", Record<ArticleId | "all", number>>;
    // @ts-expect-error or that is intersected with one
    type Single = Val.Record<"RecordSingleKey", Record<ArticleId & "x", number>>;
    expectTypeOf<[Held, HeldBeside, BesideVal, Single]>().not.toBeNever();
    type Literal =
      Invalid<"a record's keys cannot be literals; declare a Val with a field for each key">;
    expectTypeOf<CheckedRecord<Record<Mode, number>>>().toEqualTypeOf<Literal>();
    expectTypeOf<CheckedRecord<Record<Partly, number>>>().toEqualTypeOf<Literal>();
    expectTypeOf<CheckedRecord<Record<ArticleId & "x", number>>>().toEqualTypeOf<Literal>();
  });

  test("keeps `null` in the value, and a key Val beside `string` in the key", () => {
    type Views = { [key: string]: number | null; [id: ArticleId]: number | null };
    const Views = Val.Record.companion<Val.Record<"RecordViews", Views>>().build();
    expectTypeOf(Views.fromEntries)
      .parameter(0)
      .toEqualTypeOf<Iterable<readonly [string | ArticleId, number | null]>>();
  });

  test("rejects a function that has an index signature", () => {
    interface Callable {
      [key: `x-${string}`]: string;
      (): void;
    }
    // @ts-expect-error a record would drop the call signature
    type Called = Val.Record<"Called", Callable>;
    interface Newable {
      [key: string]: string;
      new (): object;
    }
    // @ts-expect-error or the construct signature
    type Built = Val.Record<"Built", Newable>;
    expectTypeOf<[Called, Built]>().not.toBeNever();
    expectTypeOf<CheckedRecord<Callable>>().toEqualTypeOf<Invalid<"functions are not allowed">>();
  });

  test("rejects a Val or a Trait as the record type, alone or beside an index signature", () => {
    type Headers = { [key: `x-${string}`]: string };
    type Sized = Trait<"Sized", { size: number }>;
    // @ts-expect-error the record would drop the trait
    type Traited = Val.Record<"Traited", Headers & Sized>;
    type Nothing = Val<"Nothing", Record<never, never>>;
    // @ts-expect-error or the brand
    type Branded = Val.Record<"Branded", Headers & Nothing>;
    type Marker = Trait<"Marker", Record<never, never>>;
    // @ts-expect-error or an `Impl`, even of a trait with no field
    type Implemented = Val.Record<"Implemented", Headers & Impl<Marker>>;
    expectTypeOf<[Traited, Branded, Implemented]>().not.toBeNever();
    expectTypeOf<
      CheckedRecord<Val.Record<"Inner", { [key: `x-${string}`]: string }>>
    >().toEqualTypeOf<Invalid<"a record is declared from a record type, not a Val or a Trait">>();
  });

  test("rejects a record type that does not say what every entry holds", () => {
    // @ts-expect-error listed keys are no index signature
    type Sizes = Val.Record<"Sizes", { s: number; l: number }>;
    // @ts-expect-error nor are they beside one
    type Mixed = Val.Record<"Mixed", { id: number; [key: `x-${string}`]: number }>;
    // @ts-expect-error nor beside a `string` index, which would drop them
    type Beside = Val.Record<"Beside", { id: number; [key: string]: number }>;
    // @ts-expect-error nor beside a pattern that matches it
    type Matched = Val.Record<"Matched", { "x-a": number; [key: `x-${string}`]: number }>;
    // @ts-expect-error a `string` index would drop the pattern's narrower value
    type Narrowed = Val.Record<"Narrowed", { [key: string]: number; [key: `x-${string}`]: 1 }>;
    // @ts-expect-error or a listed numeric key
    type Indexed = Val.Record<"Indexed", { 1: number; [key: string]: number }>;
    // @ts-expect-error a symbol index would widen the value
    type Symbols = Val.Record<"Symbols", { [key: string]: number; [key: symbol]: string }>;
    // @ts-expect-error no index signature
    type Empty = Val.Record<"Empty", Record<never, never>>;
    // @ts-expect-error a union loses the keys that one member lacks
    type Either = Val.Record<"Either", Record<string, number> | Record<string, string>>;
    // @ts-expect-error a record's keys are strings
    type Numbered = Val.Record<"Numbered", Record<number, number>>;
    type Prefixes = { [key: `x-${string}`]: number; [key: `y-${string}`]: string };
    // @ts-expect-error a record has one value type, so either prefix could hold either value
    type Split = Val.Record<"Split", Prefixes>;
    // @ts-expect-error a `string` index would drop the numeric keys' narrower value
    type Counted = Val.Record<"Counted", { [key: string]: number; [key: number]: 1 }>;
    type Within = { [key: `x-${string}`]: number; [key: `x-a${string}`]: 1 };
    // @ts-expect-error nor may a pattern hold a narrower value than one that covers it
    type Nested = Val.Record<"Nested", Within>;
    // @ts-expect-error an array is no record
    type Listed = Val.Record<"Listed", number[]>;
    // @ts-expect-error a primitive is no record
    type Scalar = Val.Record<"Scalar", string>;
    interface Headers {
      [key: `x-${string}`]: string;
    }
    interface Extended extends Headers {
      host: string;
    }
    // @ts-expect-error a listed key beside an inherited index signature
    type Inherited = Val.Record<"Inherited", Extended>;
    expectTypeOf<
      [
        Sizes,
        Mixed,
        Empty,
        Beside,
        Matched,
        Narrowed,
        Split,
        Counted,
        Nested,
        Indexed,
        Symbols,
        Either,
        Numbered,
        Listed,
        Scalar,
        Inherited,
      ]
    >().not.toBeNever();
  });

  test("names the fault where the keys are listed, or the value types differ", () => {
    expectTypeOf<CheckedRecord<{ s: number; l: number }>>().toEqualTypeOf<
      Invalid<"a record type needs an index signature with string keys, as in `{ [key: string]: V }`; for listed keys, declare a Val">
    >();
    type Prefixes = { [key: `x-${string}`]: number; [key: `y-${string}`]: string };
    expectTypeOf<CheckedRecord<Prefixes>>().toEqualTypeOf<
      Invalid<"a record has one value type; give every index signature the same value type">
    >();
  });

  test("checks a value that is an object against its own fields", () => {
    type Nested = { [key: `y-${string}`]: { [key: `x-${string}`]: string } };
    // @ts-expect-error an object keyed by a pattern is no payload
    type Groups = Val.Record<"Groups", Nested>;
    expectTypeOf<Groups>().not.toBeNever();
    // The fault is under the record's keys, so the error does not report `at` as missing.
    type Dated = { [key: string]: { at: Date } };
    expectTypeOf<CheckedRecord<Dated>[string]["at"]>().toEqualTypeOf<
      Invalid<"not a plain value">
    >();
  });

  test("holds any payload type as a value", () => {
    type Overlay = Val.Record<"RecordOverlay", { [key: string]: string }>;
    const Overlay = Val.Record.companion<Overlay>().build();
    expect(Overlay.fromEntries([["a.ts", "text"]])).toEqual({ "a.ts": "text" });
    // @ts-expect-error functions are not allowed, on the declaration
    type Bad = Val.Record<"RecordBad", { [key: string]: () => void }>;
    expectTypeOf<Bad>().not.toExtend<AnyVal>();
    // @ts-expect-error a key holding `undefined` would still be listed
    type Holey = Val.Record<"RecordHoley", { [key: string]: number | undefined }>;
    // @ts-expect-error a brand is one string literal
    type Two = Val.Record<"A" | "B", { [key: string]: number }>;
    // @ts-expect-error not any string
    type Unnamed = Val.Record<string, { [key: string]: number }>;
    // oxlint-disable-next-line no-explicit-any -- the case under test
    type Anything = any;
    // @ts-expect-error `any` is not a plain value
    type Loose = Val.Record<"RecordLoose", { [key: string]: Anything }>;
    // `any` satisfies every constraint, so the companion reports it as the record type.
    // @ts-expect-error `any` is not a plain value
    Val.Record.companion<Val.Record<"RecordAny", Anything>>();
    expectTypeOf<RecordValue<Anything>>().toEqualTypeOf<
      Invalid<"`any` and `unknown` are not plain values; write the type">
    >();
    // @ts-expect-error the option cannot be `any`
    Val.Record.companion<Prices>().option<Anything>();
    expectTypeOf<Holey | Two | Unnamed | Loose>().not.toBeNever();
    // The value names its fault.
    expectTypeOf<RecordValue<number | undefined>>().toEqualTypeOf<
      Invalid<"a record's value cannot be undefined; leave the key out">
    >();
  });

  test("goes through a custom seal on every path, which receives the record's object", () => {
    let received: unknown;
    const Capped = Val.Record.companion<Prices>()
      .implSeal((prices, sealed) => {
        expectTypeOf(prices).toEqualTypeOf<{ readonly [x: string]: Money }>();
        received = prices;
        return Object.keys(prices).length > 2 ? new RangeError("at most two") : sealed();
      })
      .build();
    // The entries are folded before the seal, so a repeated key counts once.
    const two = Capped.fromEntries([
      ["apple", apple],
      ["fig", apple],
      ["fig", fig],
    ]);
    expect(received).toEqual({ apple, fig });
    expect(two).toEqual({ apple, fig });
    expect(Capped.set(two as Prices, "kiwi", apple)).toBeInstanceOf(RangeError);

    // A derivation that changes nothing still runs the seal, and returns the value itself.
    let seals = 0;
    const Counted = Val.Record.companion<Prices>()
      .implSeal((_prices, sealed) => {
        seals += 1;
        return sealed();
      })
      .build();
    const counted = Counted.fromEntries([["apple", apple]]);
    seals = 0;
    expect(Counted.set(counted, "apple", apple)).toBe(counted);
    expect(Counted.delete(counted, "kiwi")).toBe(counted);
    expect(seals).toBe(2);

    const Kept = Val.Record.companion<Prices>()
      .implSeal((prices, sealed) =>
        Object.keys(prices).length === 0 ? new RangeError("never empty") : sealed(),
      )
      .build();
    const one = Kept.fromEntries([["apple", apple]]) as Prices;
    expect(Kept.delete(one, "apple")).toBeInstanceOf(RangeError);
  });

  test("a read by key may miss", () => {
    type Counts = Val.Record<"RecordSealedCounts", { [key: string]: number }>;
    expectTypeOf<Counts["missing"]>().toEqualTypeOf<number | undefined>();
  });

  test("a record's default seal takes no other object", () => {
    type Email = Val<"RecordSealedEmail", string>;
    type Visits = Val.Record<"RecordSealedVisits", { [email: Email]: number }>;
    Val.Record.companion<Visits>().implSeal((_visits, sealed) => {
      const raw: Record<string, number> = { "not an email": 1 };
      // @ts-expect-error `raw` has keys that `Email.seal` never checked
      return sealed(raw);
    });
  });

  test("a record's seal rejects a parameter whose values are not the payload's", () => {
    type Desks = Val.Record<"OptionalDesks", { [key: string]: { label: string | undefined } }>;
    const desks = Val.Record.companion<Desks>();
    desks.implSeal((v: Readonly<Record<string, { readonly label: string | undefined }>>) => v);
    // Its `keyof` is `string | number`, and that of the payload is `string`.
    desks.implSeal((v: { readonly [key: string]: { readonly label: string | undefined } }) => v);
    type Noted = Readonly<
      Record<string, { readonly label: string | undefined; readonly note?: 1 }>
    >;
    // @ts-expect-error a variable could hide any value under `note`
    desks.implSeal((v: Noted) => v);
  });

  test("`fromEntries` takes the record's own entries alone", () => {
    const Prices = Val.Record.companion<Prices>()
      .implSeal((_prices, sealed) => sealed())
      .build();
    const parsed: Record<string, unknown> = JSON.parse('{"apple":{"amount":1}}');
    // @ts-expect-error an unsealed object is not a Money
    Prices.fromEntries(Object.entries(parsed));
  });

  test("`create` folds the entries its function returns, and seals them", () => {
    type Tags = Val.Record<"RecordCreatedTags", { [key: string]: true }>;
    let seals = 0;
    const Tags = Val.Record.companion<Tags>()
      .implSeal((_tags, sealed) => {
        seals += 1;
        return sealed();
      })
      .implCreate((...names: string[]) => names.map((name) => [name, true] as const))
      .build();
    expect(Tags.create("a", "b", "a")).toEqual({ a: true, b: true });
    expect(seals).toBe(1);
    const listed: { a: true } = { a: true };
    // @ts-expect-error a plain object can hide entries
    Val.Record.companion<Tags>().implCreate(() => listed);

    const Fixed = Val.Record.companion<Tags>()
      .implCreate.noseal(() => [["a", true] as const])
      .build();
    expect(Fixed.create()).toEqual({ a: true });
    // @ts-expect-error a plain object can hide entries
    Val.Record.companion<Tags>().implCreate.noseal(() => listed);
  });

  test("a member reaches the record's members through what its step receives", () => {
    const Stock = Val.Record.companion<Prices>()
      .impl(({ set, delete: remove, has, keys, values, entries }) => ({
        amounts: (p) => values(p).map((money) => money.amount),
        names: (p) => keys(p),
        pairs: (p) => entries(p),
        renamed: (p, from: string, to: string) => {
          const money = p[from];
          return money && !has(p, to) ? remove(set(p, to, money), from) : p;
        },
      }))
      .implAssoc(({ fromEntries }) => ({
        of: (money: Money) => fromEntries([["apple", money]]),
      }))
      .build();
    const prices = Stock.of(apple);
    expect(prices).toEqual({ apple });
    expect(Stock.renamed(prices, "apple", "fig")).toEqual({ fig: apple });
    expectTypeOf(Stock.renamed(prices, "apple", "fig")).toEqualTypeOf<Prices>();
    // The step's readers are typed apart from the companion's.
    expectTypeOf(Stock.amounts).returns.toEqualTypeOf<number[]>();
    expectTypeOf(Stock.names).returns.toEqualTypeOf<readonly string[]>();
    expectTypeOf(Stock.pairs).returns.toEqualTypeOf<readonly (readonly [string, Money])[]>();
    // @ts-expect-error a record's steps receive no `seal`
    Val.Record.companion<Prices>().implAssoc(({ seal }) => ({ sealed: () => seal }));
  });

  test("has no `implTrait` step, since a record declares no trait", () => {
    expectTypeOf(Val.Record.companion<Prices>()).not.toHaveProperty("implTrait");
    expectTypeOf(Val.Record.companion<Prices>().impl(() => ({}))).not.toHaveProperty("implTrait");
    expectTypeOf(Val.Record.companion<Prices>().implAssoc(() => ({}))).not.toHaveProperty(
      "implTrait",
    );
    // @ts-expect-error a record declares no trait
    expectTypeOf(Val.Record.companion<Prices>().implTrait).toBeAny();
    // The step stays on a Val's builder.
    expectTypeOf(Val.companion<Money>()).toHaveProperty("implTrait");
    // It stays where the payload is not known to be a record, as with an unresolved import.
    // oxlint-disable-next-line typescript/no-explicit-any -- the case under test
    expectTypeOf<ValBuilder<any>>().toHaveProperty("implTrait");
    expectTypeOf<ValBuilder<never>>().toHaveProperty("implTrait");
  });

  test("is built by its own companion, and has no `patch`", () => {
    // @ts-expect-error a record is built by `Val.Record.companion`
    Val.companion<Prices>();
    // @ts-expect-error `Val.Record.companion` builds a `Val.Record`
    Val.Record.companion<Money>();
    // @ts-expect-error nor does `Val.of` build one
    Val.of<Prices>([["apple", apple]]);
    expectTypeOf(Prices).not.toHaveProperty("patch");
    expect(Prices).not.toHaveProperty("patch");
    // @ts-expect-error a record has no `seal` to hide
    Val.Record.companion<Prices>().option<Private<"seal">>();
    // @ts-expect-error and its own members stay
    Val.Record.companion<Prices>().option<Private<"fromEntries">>();
    // @ts-expect-error the companion's own `set`
    Val.Record.companion<Prices>().option<Private<"set">>();
    // @ts-expect-error nor a `patch` to restrict
    Val.Record.companion<Prices>().option<Unpatchable<"apple">>();
    // @ts-expect-error an option cannot be an intersection
    Val.Record.companion<Prices>().option<Private<"create"> & Private<"fromRaw">>();
    expectTypeOf(
      Val.Record.companion<Prices>()
        .option<Private<"create">>()
        .implCreate(() => [])
        .build(),
    ).not.toHaveProperty("create");
    Val.Record.companion<Prices>().impl(() => ({
      // @ts-expect-error the companion's own `has`
      has: (p: Prices) => Object.keys(p).length > 0,
      // @ts-expect-error and `set`
      set: (p: Prices) => p,
    }));
    Val.Record.companion<Prices>().impl(() => ({
      // @ts-expect-error the companion's own `keys`
      keys: (p: Prices) => Object.keys(p),
      // @ts-expect-error and `values`
      values: (p: Prices) => Object.values(p),
      // @ts-expect-error and `entries`
      entries: (p: Prices) => Object.entries(p),
    }));
    Val.Record.companion<Prices>().impl(() => ({
      // @ts-expect-error the companion's own `fromEntries`
      fromEntries: (p: Prices) => p,
    }));
    Val.Record.companion<Prices>().implAssoc(() => ({
      // @ts-expect-error nor may `.implAssoc` take a record's member name
      set: (x: string) => x,
    }));
    Val.Record.companion<Prices>().implAssoc(() => ({
      // @ts-expect-error nor `fromEntries`
      fromEntries: (x: string) => x,
    }));
    // @ts-expect-error `Val.of.nocopy` builds no record either
    Val.of.nocopy<Prices>([["apple", apple]]);
    // A name no record member takes stays free.
    Val.Record.companion<Prices>().impl(() => ({ add: (p: Prices) => p }));
  });

  test("`keys`, `values` and `entries` read the record in its own types", () => {
    type Ranks = Val.Record<"RecordRanks", { [key: ArticleId]: number }>;
    const Ranks = Val.Record.companion<Ranks>().build();
    const a = Val.of<ArticleId>("a");
    const b = Val.of<ArticleId>("b");
    const ranks = Ranks.fromEntries([
      [a, 1],
      [b, 2],
    ]);
    expect(Ranks.keys(ranks)).toEqual(["a", "b"]);
    expect(Ranks.values(ranks)).toEqual([1, 2]);
    expect(Ranks.entries(ranks)).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
    expectTypeOf(Ranks.keys(ranks)).toEqualTypeOf<readonly ArticleId[]>();
    expectTypeOf(Ranks.values(ranks)).toEqualTypeOf<readonly number[]>();
    expectTypeOf(Ranks.entries(ranks)).toEqualTypeOf<readonly (readonly [ArticleId, number])[]>();

    type Lists = Val.Record<"RecordLists", { [key: string]: { a: number[] } }>;
    const Lists = Val.Record.companion<Lists>().build();
    expectTypeOf(Lists.values(Lists.fromEntries([]))).toEqualTypeOf<
      readonly { readonly a: readonly number[] }[]
    >();
  });

  test("takes a key type of its own", () => {
    type Keys = Val.Record<"RecordKeys", { [key: ArticleId]: true }>;
    const Keys = Val.Record.companion<Keys>().build();
    Keys.fromEntries([[Val.of<ArticleId>("x"), true]]);
    // @ts-expect-error a plain string is not an ArticleId
    Keys.fromEntries([["x", true]]);
  });

  test("`PayloadOf` removes the brand from a key Val, and the value keeps it", () => {
    type Ranks = Val.Record<"RecordOpenRanks", { [key: ArticleId]: number }>;
    expectTypeOf<PayloadOf<Ranks>>().toEqualTypeOf<{ [x: string]: number | undefined }>();
    const ranks = Val.Record.companion<Ranks>().build().fromEntries([]);
    // @ts-expect-error a plain string is not an ArticleId
    expect(ranks["x"]).toBeUndefined();
  });

  test("`set` compares with `Object.is`", () => {
    type Counts = Val.Record<"RecordCounts", { [key: string]: number }>;
    const Counts = Val.Record.companion<Counts>().build();
    const counts = Counts.fromEntries([["a", Number.NaN]]);
    expect(Counts.set(counts, "a", Number.NaN)).toBe(counts);
  });

  test("a record is a field of another Val, and a recipe replaces it", () => {
    type Shop = Val<"RecordShop", { prices: Prices }>;
    const Shop = Val.companion<Shop>().build();
    const shop = Shop.seal({ prices: Prices.fromEntries([["apple", apple]]) });
    const after = Shop.patch(shop, (s) => {
      s.prices = Prices.set(s.prices, "fig", fig);
    });
    expect(after.prices).toEqual({ apple, fig });
    expectTypeOf(Val.unwrap(after).prices).toEqualTypeOf<{
      [x: string]: { amount: number } | undefined;
    }>();
  });
});

describe("data-first and data-last", () => {
  const pipe = <A, B>(a: A, f: (a: A) => B): B => f(a);
  const Named = Val.companion<User>()
    .impl(() => ({
      greet: (u) => `Hi, ${u.name}`,
      renamed: (u, name: string): User =>
        Named.patch(u, (d) => {
          d.name = name;
        }),
      noted: (u, nickname: string | undefined): User =>
        Named.patch(u, (d) => {
          d.nickname = nickname;
        }),
    }))
    .build();
  const bob = Named.seal({ id: "a", name: "bob", nickname: undefined });
  const sue = { id: "a", name: "sue" };

  test("a member takes the value first, or last", () => {
    expectTypeOf(Named.renamed(bob, "sue")).toEqualTypeOf<User>();
    expectTypeOf(Named.renamed("sue")).toEqualTypeOf<(self: User) => User>();
    expect([Named.renamed(bob, "sue"), Named.renamed("sue")(bob)]).toEqual([sue, sue]);
  });

  test("a member taking only the value has no form taking it last", () => {
    expectTypeOf(Named.greet).toEqualTypeOf<(self: User) => string>();
    // Not even at run time: called with no argument, it runs.
    // @ts-expect-error the value is required
    expect(() => Named.greet()).toThrow(TypeError);
  });

  test("so does `patch`", () => {
    expectTypeOf(
      Named.patch((d) => {
        d.name = "sue";
      }),
    ).toEqualTypeOf<(self: User) => User>();
    expect(
      Named.patch((d) => {
        d.name = "sue";
      })(bob),
    ).toEqual(sue);
  });

  test("a recipe taken last still types its draft", () => {
    const upper = Named.patch((d) => {
      d.name = d.name.toUpperCase();
    });
    // Taken last and never applied, so it only type-checks.
    Named.patch((d) => {
      // @ts-expect-error `name` is a string
      d.name = 1;
    });
    expect(upper(bob).name).toBe("BOB");
  });

  test("a member passed unapplied runs data-first, whatever the caller passes", () => {
    const greetings = [bob].map(Named.greet);
    expectTypeOf(greetings).toEqualTypeOf<string[]>();
    expectTypeOf(pipe(bob, Named.greet)).toEqualTypeOf<string>();
    expect(greetings).toEqual(["Hi, bob"]);
  });

  test("`undefined` counts as an argument", () => {
    const nicked = Named.patch(bob, (d) => {
      d.nickname = "b";
    });
    expect([Named.noted(nicked, undefined), Named.noted(undefined)(nicked)]).toStrictEqual([
      { id: "a", name: "bob", nickname: undefined },
      { id: "a", name: "bob", nickname: undefined },
    ]);
  });

  describe("a member whose arguments can be left out is rejected", () => {
    test("an optional parameter", () => {
      Val.companion<User>()
        .impl(() => ({
          // @ts-expect-error a parameter that can be left out
          at: (u: User, n?: number) => u.name.at(n ?? 0),
        }))
        .build();
    });

    test("a default parameter", () => {
      expect(() =>
        Val.companion<User>()
          .impl(() => ({
            // @ts-expect-error a parameter that can be left out
            at: (u: User, n = 0) => u.name.at(n),
          }))
          .build(),
      ).toThrow(/default or a rest parameter/);
    });

    test("a trailing parameter that takes `void`", () => {
      Val.companion<User>()
        .impl(() => ({
          // @ts-expect-error a parameter that can be left out
          at: (u: User, n: number | void) => u.name.at(n ?? 0),
        }))
        .build();
    });

    test("a rest parameter", () => {
      expect(() =>
        Val.companion<User>()
          .impl(() => ({
            // @ts-expect-error a parameter that can be left out
            joined: (u: User, ...parts: string[]) => [u.name, ...parts].join(),
          }))
          .build(),
      ).toThrow(/default or a rest parameter/);
    });

    test("no parameter at all", () => {
      expect(() =>
        Val.companion<User>()
          .impl(() => ({
            // @ts-expect-error the first parameter must be the Val
            anonymous: () => "anonymous",
          }))
          .build(),
      ).toThrow(/first parameter/);
    });

    test("but not one that takes `undefined` or `unknown`", () => {
      Val.companion<User>()
        .impl(() => ({
          at: (u, n: number | undefined) => u.name.at(n ?? 0),
          is: (u, other: unknown) => u === other,
        }))
        .build();
    });
  });
});

describe("building", () => {
  describe("companion", () => {
    test("a companion has no constructor: the seal is the only way in", () => {
      expectTypeOf(Age).not.toBeFunction();
      expect(typeof Age).not.toBe("function");
    });

    test("rejects a union of Vals, as `Val.of` does", () => {
      type Left = Val<"Left", { n: number }>;
      type Right = Val<"Right", { m: number }>;
      // @ts-expect-error a companion builds one Val
      Val.companion<Left | Right>();
      // @ts-expect-error `Val.of` builds one Val
      Val.of<Left | Right>({});
      // @ts-expect-error same, without the copy
      Val.of.nocopy<Left | Right>({});
      type Flag = Val<"Flag", boolean>;
      expect([Val.companion<Flag>().build().seal(true), Val.of<Flag>(false)]).toEqual([
        true,
        false,
      ]);
    });

    test("takes one type argument, the Val", () => {
      // @ts-expect-error an option goes in `option`
      Val.companion<User, [Private<"seal">]>();
    });

    // A left-out argument infers `never`.
    test("names the Val it builds", () => {
      expectTypeOf(Val.companion()).toEqualTypeOf<Invalid<"name the Val: `Val.companion<V>()`">>();
      expectTypeOf(Val.Record.companion()).toEqualTypeOf<
        Invalid<"name the record: `Val.Record.companion<R>()`">
      >();
    });

    test("a step does not change the builder it was taken on", () => {
      const bare = Val.companion<Age>();
      bare.impl(() => ({ label: (a) => `${a}` }));
      expect("label" in bare.build()).toBe(false);
    });
  });

  describe("build", () => {
    test("closes the chain: the companion has no step left", () => {
      const Built = Val.companion<User>()
        .implCreate((name: string) => ({ id: "a", name, nickname: undefined }))
        .impl(() => ({ greet: (u) => u.name }))
        .build();
      for (const step of [
        "impl",
        "implSeal",
        "implCreate",
        "implTrait",
        "implAssoc",
        "build",
      ] as const) {
        expectTypeOf(Built).not.toHaveProperty(step);
        expect(step in Built).toBe(false);
      }
      expect(Built.greet(Built.create("bob"))).toBe("bob");
    });

    test("a builder holds the steps alone", () => {
      const builder = Val.companion<User>()
        .implCreate((name: string) => ({ id: "a", name, nickname: undefined }))
        .impl(() => ({ greet: (u) => u.name }));
      expectTypeOf(builder).not.toHaveProperty("greet");
      for (const name of ["seal", "create", "patch", "greet", Traits])
        expect(name in builder).toBe(false);
    });

    test("a builder used as the companion says to call `.build()`", () => {
      const builder = Val.companion<User>().implCreate((name: string) => ({
        id: "a",
        name,
        nickname: undefined,
      }));
      expectTypeOf(builder.seal).toEqualTypeOf<CallBuildFirst>();
      expectTypeOf(builder.create).toEqualTypeOf<CallBuildFirst>();
      expectTypeOf(builder.patch).toEqualTypeOf<CallBuildFirst>();
    });

    test("a step keeps what the steps before it registered", () => {
      type Named = Trait<"BuiltNamed", { name: string }, { named: (self: Self) => string }>;
      const Named = Trait.companion<Named>().build();
      type Tagged = Val<"BuiltTagged", Record<never, never>, Named>;
      const Tagged = Val.companion<Tagged>()
        .implTrait(Named, () => ({ named: (t) => t.name }))
        .impl(() => ({ upper: (t) => t.name.toUpperCase() }))
        .build();
      const tagged = Tagged.seal({ name: "a" });
      expect([Tagged.named(tagged), Tagged.upper(tagged)]).toEqual(["a", "A"]);
    });
  });

  describe("the order of the steps", () => {
    type Account = Val<"OrderedAccount", { id: string; owner: string }>;
    const seal = (a: SeedOf<Account>, s: (a: SeedOf<Account>) => Account) => s(a);
    const create = (owner: string) => ({ id: "a1", owner });

    // Every message is the type a parameter takes, so passing or naming the literal is what pins
    // the wording.
    test("a step written too late says which one it belongs before", () => {
      const created = Val.companion<Account>().implCreate(create);
      // @ts-expect-error write `implSeal` before `implCreate`
      created.implSeal(seal);
      created.implSeal("write `implSeal` before `implCreate`");
    });

    test("each step of the first half is written once", () => {
      const all = Val.companion<Account>().implSeal(seal).implCreate(create);
      expectTypeOf(all).not.toHaveProperty("implSeal");
      expectTypeOf(all).not.toHaveProperty("implCreate");
    });

    test("`impl`, `implTrait` and `implAssoc` close the first half", () => {
      type Owned = Trait<"Owned", { owner: string }, { owned: (self: Self) => string }>;
      const Owned = Trait.companion<Owned>().build();
      type Held = Val<"Held", { id: string }, Owned>;
      const members = Val.companion<Account>().impl(() => ({ owned: (a) => a.owner }));
      const traits = Val.companion<Held>().implTrait(Owned, () => ({ owned: (h) => h.owner }));
      const assoc = Val.companion<Account>().implAssoc(() => ({ currency: () => "JPY" }));
      for (const step of ["implSeal", "implCreate"] as const) {
        expectTypeOf(members).not.toHaveProperty(step);
        expectTypeOf(traits).not.toHaveProperty(step);
        expectTypeOf(assoc).not.toHaveProperty(step);
      }
    });
  });

  describe("impl", () => {
    test("the first parameter is contextually the Val, so it needs no annotation", () => {
      const Greeter = Val.companion<User>()
        .impl(() => ({
          greet(u) {
            expectTypeOf(u).toEqualTypeOf<User>();
            return u.name.toUpperCase();
          },
        }))
        .build();
      expect(Greeter.greet(Greeter.seal({ id: "a", name: "bob", nickname: undefined }))).toBe(
        "BOB",
      );
    });

    test("a member that is not a function attaches as it is", () => {
      const Labelled = Val.companion<User>()
        .impl(() => ({ LABEL: "user" }))
        .build();
      expect(Labelled.LABEL).toBe("user");
    });

    test("`equals` can name an ordinary comparison", () => {
      const SameId = Val.companion<User>()
        .impl(() => ({
          equals: (a, b: User) => a.id === b.id,
        }))
        .build();
      const a = SameId.seal({ id: "a", name: "bob", nickname: undefined });
      const b = SameId.seal({ id: "a", name: "sue", nickname: undefined });

      expect(SameId.equals(a, b)).toBe(true);
      expect(equals(a, b)).toBe(false);
    });

    test("a method whose first parameter is not the Val is rejected", () => {
      Val.companion<User>()
        .impl(() => ({
          // @ts-expect-error the first parameter must be the Val; a factory belongs elsewhere
          fromId(id: string) {
            return id;
          },
        }))
        .build();
    });

    test("`seal` cannot be smuggled in as an ordinary method", () => {
      Val.companion<Age>()
        .impl(() => ({
          // @ts-expect-error `seal` belongs to .implSeal(), not to .impl()
          seal: (n: number) => Val.of<Age>(n),
        }))
        .build();
    });

    test("`create` cannot be smuggled in either: it would never reach the seal", () => {
      Val.companion<Age>()
        .impl(() => ({
          // @ts-expect-error `create` belongs to .implCreate(), not to .impl()
          create: (n: number) => Val.of<Age>(n),
        }))
        .build();
    });

    test("a member reaching `patch` or a sibling names the companion, and annotates", () => {
      const Loud = Val.companion<User>()
        .impl(() => ({
          renamed: (u, name: string): User =>
            Loud.patch(u, (d) => {
              d.name = name;
            }),
          shouted: (u): User => Loud.renamed(u, u.name.toUpperCase()),
        }))
        .build();
      const bob = Loud.seal({ id: "a", name: "bob", nickname: undefined });

      expect([Loud.renamed(bob, "sue"), Loud.shouted(bob)]).toEqual([
        { id: "a", name: "sue" },
        { id: "a", name: "BOB" },
      ]);
    });

    test("takes the members: `.build()` closes the chain, not `.impl()`", () => {
      // Never called: the empty call would throw before the type is the point.
      const bare = () => {
        // @ts-expect-error Expected 1 arguments, but got 0
        Val.companion<User>().impl().build();
      };
      expectTypeOf(bare).toBeFunction();
    });

    test("a member has no `this`, which the type says", () => {
      const Held = Val.companion<User>()
        .impl(() => ({
          method(u) {
            return [this, u] as const;
          },
          expression: function (u: User) {
            return [this, u] as const;
          },
        }))
        .build();
      const u = Held.seal({ id: "a", name: "alice", nickname: undefined });
      expectTypeOf(Held.method(u)[0]).toEqualTypeOf<undefined>();
      expectTypeOf(Held.expression(u)[0]).toEqualTypeOf<undefined>();
      expect([Held.method(u)[0], Held.expression(u)[0]]).toEqual([undefined, undefined]);
    });

    test("the function receives `seal`, `create` and `patch`, so a member reaching them needs no annotation", () => {
      const Named = Val.companion<User>()
        .implSeal((u, sealed) => (u.name ? sealed() : new RangeError("name must not be empty")))
        .implCreate((name: string) => ({ id: "n1", name, nickname: undefined }))
        .impl(({ seal, create, patch }) => ({
          renamed: (u, name: string) =>
            patch(u, (d) => {
              d.name = name;
            }),
          resealed: (u, name: string) => seal({ id: u.id, name, nickname: u.nickname }),
          another: (u) => create(u.name),
        }))
        .build();
      const u = Named.seal({ id: "a", name: "alice", nickname: undefined }) as User;
      expectTypeOf(Named.renamed(u, "bob")).toEqualTypeOf<User | RangeError>();
      expect([Named.renamed(u, "bob"), Named.resealed(u, ""), Named.another(u)]).toEqual([
        { id: "a", name: "bob" },
        new RangeError("name must not be empty"),
        { id: "n1", name: "alice" },
      ]);
    });

    test("without `implCreate`, the function receives no `create`", () => {
      Val.companion<User>()
        // @ts-expect-error `create` exists only with `implCreate`
        .impl(({ create }) => ({ again: (u) => create(u.name) }))
        .build();
    });

    test("`patch` is the library's, not yours", () => {
      Val.companion<User>()
        .impl(() => ({
          // @ts-expect-error a derivation with different rules deserves its own name
          patch: (u: User) => u,
        }))
        .build();
    });

    test("nor `dyn`, which boxes a value", () => {
      Val.companion<User>().impl(() => ({
        // @ts-expect-error the companion reserves `dyn`
        dyn: (u: User) => u.name,
      }));
    });

    // The four tests above name one `Wired` member each. This one fails if the union grows a
    // name `.impl` still accepts, which is how the two drifted apart before.
    test("no name in `Wired` is accepted", () => {
      type Accepted = {
        [K in Wired]: ((v: User) => string) extends CompanionMembers<User>[K] ? K : never;
      }[Wired];
      expectTypeOf<Accepted>().toEqualTypeOf<never>();
      // The control: without it the conditional could answer `never` for every name.
      type Greet = ((v: User) => string) extends CompanionMembers<User>["greet"] ? "greet" : never;
      expectTypeOf<Greet>().toEqualTypeOf<"greet">();
    });

    test("preserves own properties attached to a member function", () => {
      const User = Val.companion<User>()
        .impl(() => ({
          greet: Object.assign((self: User) => self.name, {
            loud: (self: User) => self.name.toUpperCase(),
          }),
          tag: Object.assign((self: User, prefix: string) => `${prefix}:${self.name}`, {
            raw: (self: User, prefix: string) => `${prefix}=${self.name}`,
          }),
        }))
        .build();
      const user = User.seal({ id: "1", name: "ada", nickname: undefined });

      expect(User.greet(user)).toBe("ada");
      expect(User.greet.loud(user)).toBe("ADA");
      expect([User.tag(user, "u"), User.tag("u")(user), User.tag.raw(user, "u")]).toEqual([
        "u:ada",
        "u:ada",
        "u=ada",
      ]);
      expectTypeOf(User.greet.loud).toEqualTypeOf<(self: User) => string>();
      expectTypeOf(User.tag.raw).toEqualTypeOf<(self: User, prefix: string) => string>();
    });
  });

  describe("implAssoc", () => {
    type Money = Val<"AssocMoney", { cents: number }>;

    test("the function receives the companion's `seal`, so a member passes the custom one", () => {
      const Money = Val.companion<Money>()
        .implSeal((m, sealed) => (m.cents >= 0 ? sealed() : new RangeError("negative")))
        .implAssoc(({ seal }) => ({ fromCents: (cents: number) => seal({ cents }) }))
        .build();
      expectTypeOf(Money.fromCents(-1)).toEqualTypeOf<Money | RangeError>();
      expect([Money.fromCents(1), Money.fromCents(-1)]).toEqual([
        { cents: 1 },
        new RangeError("negative"),
      ]);
    });

    test("and `create`, which goes through the same seal", () => {
      type Token = Val<"AssocToken", { id: string; scope: string }>;
      const Token = Val.companion<Token>()
        .implSeal((t, sealed) => (t.scope ? sealed() : undefined))
        .implCreate((scope: string) => ({ id: "t1", scope }))
        .implAssoc(({ create }) => ({ forAdmin: () => create("admin") }))
        .build();
      expectTypeOf(Token.forAdmin()).toEqualTypeOf<Token | undefined>();
      expect(Token.forAdmin()).toEqual({ id: "t1", scope: "admin" });
    });

    test("without `implCreate`, the function receives no `create`", () => {
      Val.companion<Money>()
        // @ts-expect-error `create` exists only with `implCreate`
        .implAssoc(({ create }) => ({ zero: () => create() }))
        .build();
    });

    test("the private `seal` and `create` are received too", () => {
      type Token = Val<"AssocPrivate", { id: string }>;
      const Token = Val.companion<Token>()
        .option<Private<"seal" | "create">>()
        .implCreate(() => ({ id: "fresh" }))
        .implAssoc(({ seal, create }) => ({
          fromId: (id: string) => seal({ id }),
          fresh: () => create(),
        }))
        .build();
      expectTypeOf(Token).not.toHaveProperty("seal");
      expectTypeOf(Token).not.toHaveProperty("create");
      expect([Token.fromId("a"), Token.fresh()]).toEqual([{ id: "a" }, { id: "fresh" }]);
    });

    test("a member takes its first argument first, or last", () => {
      const Money = Val.companion<Money>()
        .implAssoc(({ seal }) => ({
          scaled: (cents: number, by: number) => seal({ cents: cents * by }),
        }))
        .build();
      expectTypeOf(Money.scaled(2)).toEqualTypeOf<(cents: number) => Money>();
      expect([Money.scaled(5, 2), Money.scaled(2)(5)]).toEqual([{ cents: 10 }, { cents: 10 }]);
    });

    test("a member taking one argument has no form taking it last", () => {
      const Money = Val.companion<Money>()
        .implAssoc(({ seal }) => ({ fromCents: (cents: number) => seal({ cents }) }))
        .build();
      expectTypeOf(Money.fromCents).toEqualTypeOf<(cents: number) => Money>();
      // Not even at run time: called with no argument, it runs.
      // @ts-expect-error the argument is required
      expect(Money.fromCents()).toEqual({ cents: undefined });
    });

    test("a member passed unapplied runs first-argument-first, whatever the caller passes", () => {
      const Money = Val.companion<Money>()
        .implAssoc(({ seal }) => ({ fromCents: (cents: number) => seal({ cents }) }))
        .build();
      const moneys = [1, 2].map(Money.fromCents);
      expectTypeOf(moneys).toEqualTypeOf<Money[]>();
      expect(moneys).toEqual([{ cents: 1 }, { cents: 2 }]);
    });

    test("a member taking no argument is called as it is", () => {
      const Money = Val.companion<Money>()
        .implAssoc(({ seal }) => ({ zero: () => seal({ cents: 0 }) }))
        .build();
      expectTypeOf(Money.zero).toEqualTypeOf<() => Money>();
      expect(Money.zero()).toEqual({ cents: 0 });
    });

    test("preserves own properties attached to a member function", () => {
      const Money = Val.companion<Money>()
        .implAssoc(({ seal }) => ({
          fromCents: Object.assign((cents: number) => seal({ cents }), {
            nocopy: (cents: number) => seal.nocopy({ cents }),
          }),
          scaled: Object.assign(
            (cents: number, factor: number) => seal({ cents: cents * factor }),
            {
              nocopy: (cents: number, factor: number) => seal.nocopy({ cents: cents * factor }),
            },
          ),
        }))
        .build();

      expect([Money.fromCents(5), Money.fromCents.nocopy(5)]).toEqual([{ cents: 5 }, { cents: 5 }]);
      expect([Money.scaled(5, 2), Money.scaled(2)(5), Money.scaled.nocopy(5, 2)]).toEqual([
        { cents: 10 },
        { cents: 10 },
        { cents: 10 },
      ]);
      expectTypeOf(Money.fromCents.nocopy).toEqualTypeOf<(cents: number) => Money>();
      expectTypeOf(Money.scaled.nocopy).toEqualTypeOf<(cents: number, factor: number) => Money>();
    });

    // A value would be made when the companion is built, before what the file declares after it.
    test("a member that is not a function is rejected", () => {
      Val.companion<Money>().implAssoc(({ seal }) => ({
        // @ts-expect-error a member is a function
        zero: seal({ cents: 0 }),
        // @ts-expect-error a primitive
        one: 1,
      }));
      // A primitive reduced the message to `never`.
      expectTypeOf<LooseArity<{ one: number }>>().toEqualTypeOf<{
        one: Invalid<"`implAssoc` holds only functions, so write a value as a function that takes no argument">;
      }>();
    });

    describe("a member whose arguments can be left out is rejected", () => {
      test("an optional parameter", () => {
        Val.companion<Money>()
          .implAssoc(({ seal }) => ({
            // @ts-expect-error a parameter that can be left out
            parse: (raw: string, radix?: number) => seal({ cents: parseInt(raw, radix) }),
          }))
          .build();
      });

      test("a default parameter", () => {
        expect(() =>
          Val.companion<Money>()
            .implAssoc(({ seal }) => ({
              // @ts-expect-error a parameter that can be left out
              fromCents: (cents = 0) => seal({ cents }),
            }))
            .build(),
        ).toThrow(/default or a rest parameter/);
      });

      test("a rest parameter", () => {
        expect(() =>
          Val.companion<Money>()
            .implAssoc(({ seal }) => ({
              // @ts-expect-error a parameter that can be left out
              sum: (...cents: number[]) => seal({ cents: cents.reduce((a, b) => a + b, 0) }),
            }))
            .build(),
        ).toThrow(/default or a rest parameter/);
      });
    });

    test("is written any number of times, before and after `impl` and `implTrait`", () => {
      type Priced = Trait<"AssocPriced", { cents: number }, { price: (self: Self) => string }>;
      const Priced = Trait.companion<Priced>().build();
      type Item = Val<"AssocItem", Record<never, never>, Priced>;
      const Item = Val.companion<Item>()
        .implAssoc(({ seal }) => ({ fromCents: (cents: number) => seal({ cents }) }))
        .implTrait(Priced, () => ({ price: (i) => `${i.cents}` }))
        .impl(() => ({ doubled: (i): Item => Item.fromCents(i.cents * 2) }))
        // A member reaching the companion names it and annotates its return type, as in `impl`.
        .implAssoc(() => ({
          sum: (items: readonly Item[]): Item =>
            Item.fromCents(items.reduce((total, i) => total + i.cents, 0)),
        }))
        .build();
      const five = Item.fromCents(5);
      expectTypeOf(five).toEqualTypeOf<Item>();
      expect([Item.sum([five, five]), Item.doubled(five), Item.price(five)]).toEqual([
        { cents: 10 },
        { cents: 10 },
        "5",
      ]);
    });

    test("a name is taken once, across `impl`, `implTrait` and `implAssoc`", () => {
      type Priced = Trait<"AssocTaken", { cents: number }, { price: (self: Self) => string }>;
      const Priced = Trait.companion<Priced>().build();
      type Item = Val<"AssocTakenItem", Record<never, never>, Priced>;
      const priced = Val.companion<Item>().implTrait(Priced, () => ({
        price: (i) => `${i.cents}`,
      }));
      // @ts-expect-error this name is already taken
      priced.implAssoc(() => ({ price: (cents: number) => `${cents}` }));
      const assoc = Val.companion<Item>().implAssoc(() => ({
        // @ts-expect-error only `implTrait` may register a trait's member
        price: (cents: number) => `${cents}`,
      }));
      assoc.implTrait(
        // @ts-expect-error another member already answers to one of these names
        Priced,
        () => ({ price: (i: Item) => `${i.cents}` }),
      );
      // @ts-expect-error this name is already taken
      assoc.implAssoc(() => ({ price: (cents: number) => `${cents}` }));
      // @ts-expect-error this name is already taken
      assoc.impl(() => ({ price: (i: Item) => `${i.cents}` }));
      const impl = Val.companion<Item>().impl(() => ({ cost: (i) => i.cents }));
      // @ts-expect-error this name is already taken
      impl.impl(() => ({ cost: (i: Item) => i.cents }));
      // @ts-expect-error this name is already taken
      impl.implAssoc(() => ({ cost: (cents: number) => cents }));
      const unit = Val.companion<Item>().implAssoc(() => ({ unit: () => "$" }));
      // @ts-expect-error this name is already taken
      unit.impl(() => ({ unit: (i: Item) => i.cents }));
      // The error a constant gets says so too.
      unit.impl(() => ({ unit: null! as Invalid<"this name is already taken"> }));
    });

    test("a step that returns no member takes no name", () => {
      const Item = Val.companion<Money>()
        .impl(() => ({}))
        .implAssoc(() => ({}))
        .impl(() => ({ doubled: (m) => m.cents * 2 }))
        .build();

      expectTypeOf(Item).not.toHaveProperty("whatever");
      expect(Item.doubled(Item.seal({ cents: 2 }))).toBe(4);
      const fns: Record<string, () => number> = { any: () => 1 };
      // A step that returns a record keeps it.
      const Held = Val.companion<Money>()
        .implAssoc(() => fns)
        .build();
      expect(Held["any"]?.()).toBe(1);
      Val.companion<Money>()
        .impl(() => ({}))
        // @ts-expect-error nothing registered `nope`
        .impl(({ nope }) => ({ read: () => nope }));
      const hidden = Val.companion<Money>()
        .option<Private<"nope">>()
        .impl(() => ({}));
      // @ts-expect-error nor may `Private` hide it
      expect(() => hidden.build()).not.toThrow();
    });

    test("a name in `Wired` is not accepted", () => {
      // @ts-expect-error a name the library reserves
      Val.companion<Money>().implAssoc(() => ({ seal: (cents: number) => cents }));
    });

    test("a member has no `this`, which the type says", () => {
      const Held = Val.companion<Money>()
        .implAssoc(() => ({
          fromCents(cents: number): unknown {
            expectTypeOf(this).toEqualTypeOf<undefined>();
            return [this, cents];
          },
          zero(): unknown {
            return this;
          },
        }))
        .build();
      expect([Held.fromCents(1), Held.zero()]).toEqual([[undefined, 1], undefined]);
    });
  });

  describe("a step's function receives the members registered before it", () => {
    type Shouting = Trait<
      "PriorShouting",
      { name: string },
      { shout: (self: Self) => string; whisper: (self: Self) => string }
    >;
    const Shouting = Trait.companion<Shouting>()
      .impl(() => ({ whisper: (s) => s.name.toLowerCase() }))
      .build();
    type Pet = Val<"PriorPet", { age: number }, Shouting>;

    test("from every kind of step, in the order written, with no annotation", () => {
      const Pet = Val.companion<Pet>()
        .implAssoc(({ seal }) => ({ named: (name: string, age: number) => seal({ name, age }) }))
        .impl(({ patch, named }) => ({
          aged: (p, by: number) =>
            patch(p, (d) => {
              d.age = p.age + by;
            }),
          reborn: (p) => named(p.name, 0),
        }))
        .implAssoc(() => ({ mark: () => "" }))
        .implTrait(Shouting, ({ aged, mark }) => ({
          shout: (p) => `${p.name}${mark()}${aged(p, 1).age}`,
        }))
        .impl(({ aged, shout, whisper }) => ({
          // Both call forms, as on the companion.
          older: (p) => aged(2)(aged(p, 1)),
          loud: (p) => `${shout(p)}/${whisper(p)}`,
        }))
        .implAssoc(({ named, older }) => ({ old: (name: string) => older(named(7)(name)) }))
        .build();
      const rex = Pet.named("Rex", 1);

      expectTypeOf(Pet.old).toEqualTypeOf<(name: string) => Pet>();
      expectTypeOf(Pet.reborn(rex)).toEqualTypeOf<Pet>();
      expect([Pet.older(rex).age, Pet.reborn(rex).age, Pet.loud(rex), Pet.old("Tom")]).toEqual([
        4,
        0,
        "Rex2/rex",
        { name: "Tom", age: 10 },
      ]);
      expect(Pet.dyn<Shouting>(rex).shout()).toBe("Rex2");
    });

    test("but not one no step before it registered, and with its parameters checked", () => {
      Val.companion<Pet>()
        // @ts-expect-error `later` is not registered yet
        .impl(({ later }) => ({ first: () => later }));
      Val.companion<Pet>()
        .impl(() => ({ later: (p) => p.age }))
        // @ts-expect-error `later` takes the Val alone
        .impl(({ later }) => ({ wrong: (p) => later(p, 1) }));
    });

    test("on a record, beside its own members", () => {
      type Stock = Val.Record<"PriorStock", { [key: string]: number }>;
      const Stock = Val.Record.companion<Stock>()
        .implAssoc(({ fromEntries }) => ({ of: (key: string) => fromEntries([[key, 1]]) }))
        .impl(({ set }) => ({ added: (s, key: string) => set(s, key, (s[key] ?? 0) + 1) }))
        .impl(({ added }) => ({ twice: (s, key: string) => added(added(s, key), key) }))
        .implAssoc(({ of, twice }) => ({ three: (key: string) => twice(of(key), key) }))
        .build();

      expectTypeOf(Stock.three("a")).toEqualTypeOf<Stock>();
      expect(Stock.three("a")).toEqual({ a: 3 });
    });
  });

  describe("implSeal", () => {
    type Score = Val<"Score", { points: number }>;
    type Email = Val<"Email", string>;
    type Point = Val<"Point", { x: number; y: number }>;

    test("methods added afterwards keep the contextual type and the routing", () => {
      const Score = Val.companion<Score>()
        .implSeal((s, sealed) => {
          expectTypeOf(s).toEqualTypeOf<{ readonly points: number }>();
          return sealed();
        })
        .impl(() => ({
          double(v) {
            expectTypeOf(v).toEqualTypeOf<Score>();
            return v.points * 2;
          },
        }))
        .build();

      const s = Score.seal({ points: 3 });
      expect(Score.double(s)).toBe(6);
      expectTypeOf(
        Score.patch(s, (d) => {
          d.points = 1;
        }),
      ).toEqualTypeOf<Score>();
    });

    test("the default seal comes in as a second parameter, and brands the payload", () => {
      const Email = Val.companion<Email>()
        .implSeal((s: string, sealed) => {
          expectTypeOf(sealed).toEqualTypeOf<() => Email>();
          return s.includes("@") ? sealed() : undefined;
        })
        .build();

      const e = Email.seal("a@b.com");
      expectTypeOf(e).toEqualTypeOf<Email | undefined>();
      expect(e).toBe("a@b.com");
      expect(Email.seal("a")).toBeUndefined();
      expectTypeOf(Email.seal).parameters.toEqualTypeOf<[string]>();
    });

    test("the default seal takes no changed payload", () => {
      Val.companion<User>()
        // @ts-expect-error `sealed()` brands the payload the seal received
        .implSeal((user, sealed) => sealed({ ...user, name: "" }))
        .build();
    });

    test("the default seal copies, so the value is detached from the raw payload", () => {
      type Box = Val<"Box", { tags: string[] }>;
      const Box = Val.companion<Box>()
        .implSeal((_b, sealed) => sealed())
        .build();
      const raw = { tags: ["a"] };
      const b = Box.seal(raw);
      raw.tags.push("b");
      expect(b.tags).toEqual(["a"]);
    });

    test("keeps a `__proto__` key an own property", () => {
      const Tags = Val.Record.companion<Tags>()
        .implSeal((_t, sealed) => sealed())
        .build();
      const tags = Tags.fromEntries([
        ["a", true],
        ["__proto__", true],
      ]);
      expect(Object.keys(tags)).toEqual(["a", "__proto__"]);
    });

    const changed = new TypeError("The payload changed while the custom seal was running.");

    test("detects a getter that changes between validation and copying", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((r, sealed) => {
          expect(r.n).toBeTypeOf("number"); // validation observes the input before the default seal copies it
          return sealed();
        })
        .build();
      let n = 0;
      const input = {
        get n() {
          return ++n;
        },
      };

      expect(() => Reading.seal(input)).toThrow(changed);
    });

    test("detects a getter that changes while the default seal copies", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((_r, sealed) => sealed())
        .build();
      let reads = 0;
      const input = {
        // Reads 1 and 2 are the comparisons before the copy.
        get n() {
          return ++reads > 2 ? 2 : 1;
        },
      };

      expect(() => Reading.seal(input)).toThrow(changed);
    });

    test("`nocopy` leaves a payload changed inside the custom seal unfrozen", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((r, sealed) => {
          (r as { n: number }).n += 1;
          return sealed();
        })
        .build();
      const raw = { n: 1 };

      expect(() => Reading.seal.nocopy(raw)).toThrow(changed);
      expect(Object.isFrozen(raw)).toBe(false);
    });

    test("detects mutation of the original input inside the custom seal", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((r, sealed) => {
          (r as { n: number }).n += 1;
          return sealed();
        })
        .build();

      expect(() => Reading.seal({ n: 1 })).toThrow(changed);
    });

    test("allows a stable reactive Proxy and detaches the result", () => {
      type Box = Val<"Box", { nested: { n: number } }>;
      const Box = Val.companion<Box>()
        .implSeal((_b, sealed) => sealed())
        .build();
      const target = { nested: { n: 1 } };
      const input = new Proxy<typeof target>(target, {
        ownKeys: Reflect.ownKeys,
        getOwnPropertyDescriptor: Reflect.getOwnPropertyDescriptor,
        get: Reflect.get,
      });

      const box = Box.seal(input);
      expect(box).toEqual({ nested: { n: 1 } });
      expect(box).not.toBe(input);
      expect(box.nested).not.toBe(target.nested);
      target.nested.n = 2;
      expect(box.nested.n).toBe(1);
    });

    test("stops at a value already sealed, however often the payload holds it", () => {
      type Tree = Val<"Tree", { kids: Rec<Tree>[] }>;
      const Tree = Val.companion<Tree>()
        .implSeal((_t, sealed) => sealed())
        .build();
      let tree = Tree.seal({ kids: [] });
      const started = performance.now();
      // Each level holds the one below twice, so walking into it doubles the work per level.
      for (let depth = 0; depth < 20; depth++) tree = Tree.seal({ kids: [tree, tree] });
      expect(performance.now() - started).toBeLessThan(100);
    });

    test("still detects a change beside a value already sealed", () => {
      type Leaf = Val<"Leaf", { n: number }>;
      const Leaf = Val.companion<Leaf>().build();
      type Pair = Val<"Pair", { leaf: Leaf; n: number }>;
      const Pair = Val.companion<Pair>()
        .implSeal((p, sealed) => {
          (p as { n: number }).n += 1;
          return sealed();
        })
        .build();

      expect(() => Pair.seal({ leaf: Leaf.seal({ n: 1 }), n: 1 })).toThrow(changed);
    });

    test("reuses the starting snapshot for every default seal call", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((r, sealed) => {
          const first = sealed();
          (r as { n: number }).n += 1;
          return [first, sealed()] as const;
        })
        .build();

      expect(() => Reading.seal({ n: 1 })).toThrow(changed);
    });

    test("does no comparison when a rejected result never calls the default seal", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((_r): Result<Reading> => ({
          ok: false,
          error: "rejected",
        }))
        .build();
      let n = 0;
      const input = {
        get n() {
          return ++n;
        },
      };

      expect(Reading.seal(input)).toEqual({ ok: false, error: "rejected" });
    });

    test("a class instance, a cyclic object or a throwing getter that fits the payload reaches the custom seal", () => {
      type Reading = Val<"Reading", { n: number }>;
      const Reading = Val.companion<Reading>()
        .implSeal((r) => r.n)
        .build();
      class Source {
        n = 1;
      }
      const cyclic: { n: number; self?: unknown } = { n: 2 };
      cyclic.self = cyclic;

      expect(Reading.seal(new Source())).toBe(1);
      expect(Reading.seal(cyclic)).toBe(2);
      const throwing = {
        n: 3,
        get rest(): never {
          throw new Error("read");
        },
      };
      expect(Reading.seal(throwing)).toBe(3);
    });

    test("the seal accepts an existing value as readily as a raw payload", () => {
      const Score = Val.companion<Score>()
        .implSeal((_s, sealed) => sealed())
        .build();
      const s = Val.of<Score>({ points: 3 });
      expect(Score.seal(s)).toEqual({ points: 3 });
    });

    test("seal may return a Result (the library never inspects it)", () => {
      expect(Age.seal(30)).toEqual({ ok: true, value: 30 });
      expect(Age.seal(-1)).toEqual({ ok: false, error: "age must be a non-negative integer" });
    });

    test("a constructor that cannot take the payload is rejected where it is written", () => {
      const point = Val.companion<Point>().build();
      Val.companion<Point>()
        .implSeal(
          // @ts-expect-error a seal must accept the whole payload; this one takes two numbers
          (x: number, y: number) => point.seal({ x, y }),
        )
        .build();
    });

    describe("the seal's parameter", () => {
      type City = Val<"SealCity", { name: string }>;
      type Shop = Val<
        "SealShop",
        {
          name: string;
          home: City | undefined;
          at: { x: number; tags: string[] };
          pair: [number, { a: 1 }];
          desks: { label: string | undefined }[];
          empty: {};
        }
      >;
      interface Plain {
        readonly name: string;
        readonly home: City | undefined;
        readonly at: { readonly x: number; readonly tags: readonly string[] };
        readonly pair: readonly [number, { readonly a: 1 }];
        readonly desks: readonly { readonly label: string | undefined }[];
        readonly empty: {};
      }
      const builder = Val.companion<Shop>();
      type Verdict<P> = Parameters<typeof builder.implSeal<[shop: P], unknown>>[0];
      type With<F> = Omit<Plain, keyof F> & Readonly<F>;
      type Refused =
        Invalid<"a seal's parameter is the read-only payload; remove its annotation, or write `SeedOf<V>`">;

      test("the companion's `seal` takes the payload alone, though the custom seal takes another argument", () => {
        const User = Val.companion<User>()
          .implSeal((_u, sealed?: () => User) => sealed?.())
          .build();
        expectTypeOf(User.seal).parameters.toEqualTypeOf<[SeedOf<User>]>();
        expectTypeOf(User.seal.nocopy).parameters.toEqualTypeOf<[SeedOf<User>]>();
      });

      test("the payload's type is accepted, written with an interface or `SeedOf`", () => {
        builder.implSeal((_shop: Plain, sealed) => sealed());
        builder.implSeal((_shop: SeedOf<Shop>, sealed) => sealed());
        // A field's type can come from `SeedOf` too.
        builder.implSeal((_shop: With<{ at: SeedOf<Shop>["at"] }>, sealed) => sealed());
        builder.implSeal(() => 1);

        type Tree = Val<"SealTree", { n: number; kids: Rec<Tree>[]; up: Rec<Tree> | null }>;
        Val.companion<Tree>().implSeal(
          (_tree: Readonly<{ n: number; kids: readonly Tree[]; up: Tree | null }>, sealed) =>
            sealed(),
        );
        Val.companion<Val<"SealMarker", {}>>().implSeal((_marker: {}, sealed) => sealed());
        Val.companion<Val<"SealAge", number>>().implSeal((_n: number, sealed) => sealed());
      });

      test("`any` is accepted, whole or in a field", () => {
        // oxlint-disable-next-line no-explicit-any -- the case under test
        builder.implSeal((_shop: any, sealed) => sealed());
        // oxlint-disable-next-line no-explicit-any -- the case under test
        builder.implSeal((_shop: With<{ at: any }>, sealed) => sealed());
      });

      test("a parameter that takes more than the payload is rejected", () => {
        expectTypeOf<Verdict<unknown>>().toExtend<Refused>();
        expectTypeOf<Verdict<object>>().toExtend<Refused>();
        expectTypeOf<Verdict<Plain | undefined>>().toExtend<Refused>();
        expectTypeOf<Verdict<{ readonly name: string }>>().toExtend<Refused>();
        expectTypeOf<Verdict<With<{ home?: City | undefined }>>>().toExtend<Refused>();
        expectTypeOf<Verdict<With<{ at: unknown }>>>().toExtend<Refused>();

        const color = Val.companion<Val<"SealColor", "red" | "blue">>();
        expectTypeOf<
          Parameters<typeof color.implSeal<[c: string], unknown>>[0]
        >().toExtend<Refused>();
      });

      // A variable that fits the payload can hold any value under such a key.
      test("a parameter with a key the payload lacks is rejected, at any depth", () => {
        expectTypeOf<Verdict<With<{ nick?: string }>>>().toExtend<Refused>();
        expectTypeOf<Verdict<With<{ nick?: never }>>>().toExtend<Refused>();
        expectTypeOf<Verdict<With<{ 0?: number }>>>().toExtend<Refused>();
        expectTypeOf<Verdict<Plain | With<{ nick: string }>>>().toExtend<Refused>();
        expectTypeOf<Verdict<Plain & { readonly [key: string]: unknown }>>().toExtend<Refused>();
        type At = Readonly<{ x: number; tags: readonly string[]; y?: number }>;
        expectTypeOf<Verdict<With<{ at: At }>>>().toExtend<Refused>();
        type Pair = readonly [number, Readonly<{ a: 1; b?: 1 }>];
        expectTypeOf<Verdict<With<{ pair: Pair }>>>().toExtend<Refused>();
        type Desks = readonly Readonly<{ label: string | undefined; note?: string }>[];
        expectTypeOf<Verdict<With<{ desks: Desks }>>>().toExtend<Refused>();
        type Home = (City & { readonly note?: string }) | undefined;
        expectTypeOf<Verdict<With<{ home: Home }>>>().toExtend<Refused>();

        // `length` is a key of the `string` beside the object.
        const mixed = Val.companion<Val<"SealMixed", { m: { a: string } | string }>>();
        type Mixed<P> = Parameters<typeof mixed.implSeal<[P], unknown>>[0];
        expectTypeOf<
          Mixed<{ readonly m: Readonly<{ a: string; length?: number }> | string }>
        >().toExtend<Refused>();
        // `a` is a key of the other tuple's element.
        type Tuples = Val<"SealTuples", { r: [{ a: 1 }] | [{ b: 1 }, 1] }>;
        const tuples = Val.companion<Tuples>();
        type Merged = {
          readonly r: readonly [Readonly<{ a: 1 }>] | readonly [Readonly<{ b: 1; a?: 1 }>, 1];
        };
        expectTypeOf<
          Parameters<typeof tuples.implSeal<[Merged], unknown>>[0]
        >().toExtend<Refused>();
        // The other tuple has no second element.
        type Uneven = Val<"SealUnevenTuples", { r: [{ a: 1 }] | [{ b: 1 }, { c: 1 }] }>;
        const uneven = Val.companion<Uneven>();
        type Longer = {
          readonly r:
            | readonly [Readonly<{ a: 1 }>]
            | readonly [Readonly<{ b: 1 }>, Readonly<{ c: 1; d?: 1 }>];
        };
        expectTypeOf<
          Parameters<typeof uneven.implSeal<[Longer], unknown>>[0]
        >().toExtend<Refused>();
      });

      test("a parameter with a key only another member of a union has is rejected", () => {
        type Pairs = Val<"SealUnion", { r: [{ a: 1 }] | [{ b: 1; c: number | undefined }] }>;
        const pairs = Val.companion<Pairs>();
        type Other = readonly [{ readonly b: 1; readonly c: number | undefined }];
        pairs.implSeal((_p: { readonly r: readonly [{ readonly a: 1 }] | Other }, sealed) =>
          sealed(),
        );
        type Moved = { readonly r: readonly [{ readonly a: 1; readonly c?: number }] | Other };
        expectTypeOf<Parameters<typeof pairs.implSeal<[Moved], unknown>>[0]>().toExtend<Refused>();
      });

      test("a union whose members overlap is compared member by member", () => {
        type Optional = number | undefined;
        type Wide = Val<"SealWide", { r: [{ a: 1 | 2 }] | [{ a: 1; c: Optional }] }>;
        const wide = Val.companion<Wide>();
        type OnWide<P> = Parameters<typeof wide.implSeal<[P], unknown>>[0];
        wide.implSeal(
          (w: {
            readonly r:
              | readonly [{ readonly a: 1 | 2 }]
              | readonly [{ readonly a: 1; readonly c: Optional }];
          }) => w,
        );
        // A value of the first member can hide any value under `c`.
        type Hidden = {
          readonly r:
            | readonly [{ readonly a: 1 | 2 }]
            | readonly [{ readonly a: 1; readonly c?: Optional }];
        };
        expectTypeOf<OnWide<Hidden>>().toExtend<Refused>();
        // Both members of the payload fit this one, and `c` is in one of them.
        expectTypeOf<
          OnWide<{ readonly r: readonly [{ readonly a: 1 | 2; readonly c?: Optional }] }>
        >().toExtend<Refused>();
      });

      test("one member of the payload may be written as several, none with a key it lacks", () => {
        const side = Val.companion<Val<"SealSide", { at: "left" | "right" }>>();
        side.implSeal((_s: { readonly at: "left" } | { readonly at: "right" }, sealed) => sealed());
        type Legs = Val<"SealLegs", { r: ["c", 1] | ["a" | "b", 1, 1] }>;
        type Split = readonly ["c", 1] | readonly ["a", 1, 1] | readonly ["b", 1, 1];
        Val.companion<Legs>().implSeal((_legs: { readonly r: Split }, sealed) => sealed());
        type Extra = { readonly at: "left"; readonly note?: string } | { readonly at: "right" };
        expectTypeOf<Parameters<typeof side.implSeal<[Extra], unknown>>[0]>().toExtend<Refused>();
      });

      test("a payload that references itself without `Rec` is compared at every depth", () => {
        interface Node {
          readonly v: 1;
          readonly next: Node | null;
          readonly kids: readonly Node[];
        }
        const list = Val.companion<Val<"SealNode", Node>>();
        type OnList<P> = Parameters<typeof list.implSeal<[P], unknown>>[0];
        list.implSeal((_node, sealed) => sealed());
        list.implSeal((_node: Node, sealed) => sealed());
        interface Noted {
          readonly v: 1;
          readonly next: Noted | null;
          readonly kids: readonly Noted[];
          readonly note?: string;
        }
        expectTypeOf<OnList<Noted>>().toExtend<Refused>();
        // `Node` and `Noted` are assignable to each other, and only `Noted` has `note`.
        type Under<T> = { readonly v: 1; readonly next: T | null; readonly kids: readonly Node[] };
        list.implSeal((_node: Under<Under<Under<Node>>>, sealed) => sealed());
        expectTypeOf<OnList<Under<Under<Under<Noted>>>>>().toExtend<Refused>();

        // `Mark` fits the payload at the root and one level down. Below that, the payload has no `z`.
        type Optional = number | undefined;
        type Mark = {
          readonly v: 1;
          readonly z: Optional;
          readonly r: readonly [Mark] | readonly [{ readonly v: 1 }] | null;
        };
        type Inner = { v: 1; z: Optional; r: [{ v: 1 }] | null };
        type Marked = Val<"SealMark", { v: 1; z: Optional; r: [Inner] | [{ v: 1 }] | null }>;
        const marked = Val.companion<Marked>();
        expectTypeOf<Parameters<typeof marked.implSeal<[Mark], unknown>>[0]>().toExtend<Refused>();
      });

      test("the comparison stops at a Val, even one whose payload grows at each level", () => {
        interface Grow<T> {
          readonly t: T;
          readonly next: Grow<readonly T[]> | null;
        }
        type Growing = Val<"SealGrowing", Grow<1>>;
        const holder = Val.companion<Val<"SealHolder", { g: Growing }>>();
        holder.implSeal((_h: { readonly g: Growing }, sealed) => sealed());
      });

      test("deeply nested arrays are compared down to their elements", () => {
        type List<T> = readonly T[];
        type Deep<T> = { readonly r: List<List<List<List<List<T>>>>> };
        const deep = Val.companion<Val<"SealDeep", { r: { a: 1 }[][][][][] }>>();
        deep.implSeal((_d: Deep<{ readonly a: 1 }>, sealed) => sealed());
        type Extra = Deep<{ readonly a: 1; readonly z?: 1 }>;
        expectTypeOf<Parameters<typeof deep.implSeal<[Extra], unknown>>[0]>().toExtend<Refused>();
      });

      test("each member of a union in the parameter is compared with one member of the payload's", () => {
        type Union = Val<"SealMembers", { r: [{ a: 1 }] | [{ b: 1; c: number | undefined }, 1] }>;
        const members = Val.companion<Union>();
        type Members<R> = Parameters<typeof members.implSeal<[{ readonly r: R }], unknown>>[0];
        type Second = readonly [Readonly<{ b: 1; c: number | undefined }>, 1];
        members.implSeal((_v: { readonly r: readonly [Readonly<{ a: 1 }>] | Second }, sealed) =>
          sealed(),
        );
        // `c` is a key of the other member, and its type there takes `number`.
        type Hidden = readonly [Readonly<{ a: 1; c?: number }>];
        expectTypeOf<Members<Hidden | Second>>().toExtend<Refused>();

        // Each element of the third tuple is in the payload, but no member has both.
        const crossed =
          Val.companion<
            Val<"SealCrossed", { r: [{ a: 1 }, { a: 1; d: 1 }] | [{ a: 1; c: 1 }, { a: 1 }] }>
          >();
        type Alone = Readonly<{ a: 1 }>;
        type WithC = Readonly<{ a: 1; c: 1 }>;
        type WithD = Readonly<{ a: 1; d: 1 }>;
        type Crossed = {
          readonly r: readonly [Alone, WithD] | readonly [WithC, Alone] | readonly [WithC, WithD];
        };
        expectTypeOf<
          Parameters<typeof crossed.implSeal<[Crossed], unknown>>[0]
        >().toExtend<Refused>();

        // The second tuple's element is the first of the payload's longer tuple, but the lengths differ.
        const lengths =
          Val.companion<Val<"SealLengths", { r: [{ a: 1 }] | [{ a: 1; c: 1 }, 1] }>>();
        type Shorter = { readonly r: readonly [Alone] | readonly [WithC] | readonly [WithC, 1] };
        expectTypeOf<
          Parameters<typeof lengths.implSeal<[Shorter], unknown>>[0]
        >().toExtend<Refused>();
      });

      test("a nested Val with a field's type changed is rejected", () => {
        type Town = Val<"SealTown", { name: string; loc: { x: number } }>;
        type Code = Val<"SealCode", string>;
        type Fields = { town: Town; near: Town[]; code: Code | null };
        const house = Val.companion<Val<"SealHouse", Fields>>();
        type House = Readonly<{ town: Town; near: readonly Town[]; code: Code | null }>;
        type Seal<P> = Parameters<typeof house.implSeal<[P], unknown>>[0];
        type Changed<F> = Omit<House, keyof F> & Readonly<F>;

        house.implSeal((_h: Changed<{ town: Town }>, sealed) => sealed());
        type Writable = Town & { readonly loc: { x: number } };
        expectTypeOf<Seal<Changed<{ town: Writable }>>>().toExtend<Refused>();
        expectTypeOf<Seal<Changed<{ near: readonly Writable[] }>>>().toExtend<Refused>();
        type Wider = Town & { readonly loc: { readonly z?: 1 } };
        expectTypeOf<Seal<Changed<{ town: Wider }>>>().toExtend<Refused>();
        // A Val that holds a primitive is a primitive to TypeScript too.
        type Noted = (Code & { readonly note?: string }) | null;
        expectTypeOf<Seal<Changed<{ code: Noted }>>>().toExtend<Refused>();
      });

      // Through a writable key, the seal would change the object the caller passed.
      test("a parameter with a writable key is rejected, at any depth", () => {
        expectTypeOf<Verdict<Omit<Plain, "name"> & { name: string }>>().toExtend<Refused>();
        type At = { x: number; readonly tags: readonly string[] };
        expectTypeOf<Verdict<With<{ at: At }>>>().toExtend<Refused>();
        type Pair = readonly [number, { a: 1 }];
        expectTypeOf<Verdict<With<{ pair: Pair }>>>().toExtend<Refused>();
        type Desks = readonly { label: string | undefined }[];
        expectTypeOf<Verdict<With<{ desks: Desks }>>>().toExtend<Refused>();

        type Home = (City & { name: string }) | undefined;
        expectTypeOf<Verdict<With<{ home: Home }>>>().toExtend<Refused>();
        type Tags = { readonly x: number; readonly tags: string[] };
        // @ts-expect-error `push` would change the caller's array
        builder.implSeal((_shop: With<{ at: Tags }>) => 1);
        // @ts-expect-error same for a tuple
        builder.implSeal((_shop: With<{ pair: [number, { readonly a: 1 }] }>) => 1);

        const scores = Val.Record.companion<Val.Record<"SealScores", Record<string, number>>>();
        expectTypeOf<
          Parameters<typeof scores.implSeal<[Record<string, number>], unknown>>[0]
        >().toExtend<Refused>();
        // `keyof` gives `string | number` alone, so it hides `q`.
        const points =
          Val.Record.companion<Val.Record<"SealPoints", Record<string, { n: number }>>>();
        type Point = { readonly n: number };
        type Named = { readonly [key: string]: Point; q?: Point };
        expectTypeOf<Parameters<typeof points.implSeal<[Named], unknown>>[0]>().toExtend<Refused>();
        // One member of the union is read-only.
        const tuples = Val.companion<Val<"SealWritable", { r: [{ a: 1 }] | [{ b: 1 }, 1] }>>();
        type Half = { readonly r: readonly [{ readonly a: 1 }] | readonly [{ b: 1 }, 1] };
        expectTypeOf<Parameters<typeof tuples.implSeal<[Half], unknown>>[0]>().toExtend<Refused>();
      });

      test("a tuple's elements are compared position by position", () => {
        type Element = { a: 1; b: 1 | undefined };
        const pair = Val.companion<Val<"SealPair", [{ a: 1 }, Element]>>();
        type Swapped = readonly [Readonly<{ a: 1; b?: 1 | undefined }>, Readonly<Element>];
        expectTypeOf<Parameters<typeof pair.implSeal<[Swapped], unknown>>[0]>().toExtend<Refused>();
      });

      test("a union of parameter lists is rejected where one takes more than the payload", () => {
        type Name = Val<"SealName", { name: string }>;
        type Lists =
          | [Readonly<{ name: string }>]
          | [Readonly<{ name: string; nick?: string }>, unknown];
        Val.companion<Name>()
          // @ts-expect-error the second list's `nick` is not in the payload
          .implSeal((...name: Lists) => name.length)
          .build();
      });
    });

    describe("the seal's return", () => {
      test("a return that can be awaited is rejected", () => {
        Val.companion<Age>()
          // @ts-expect-error a seal is synchronous
          .implSeal(async (_n, sealed) => sealed())
          .build();
        Val.companion<Val<"Email", string>>()
          // @ts-expect-error same for a string payload
          .implSeal(async (_e, sealed) => sealed())
          .build();
        Val.companion<Age>()
          // @ts-expect-error a union that includes a promise is the same
          .implSeal((n, sealed) => (n > 0 ? sealed() : Promise.resolve(sealed())))
          .build();
        Val.companion<Age>()
          // @ts-expect-error so is a `PromiseLike`, which an async result type implements
          .implSeal((_n, sealed) => Promise.resolve(sealed()) as PromiseLike<Age>)
          .build();
      });

      test("a return typed `any` is accepted", () => {
        Val.companion<Age>()
          // oxlint-disable-next-line no-explicit-any -- the case under test
          .implSeal((_n, sealed): any => sealed())
          .build();
      });
    });

    describe("a seal made by a generic helper", () => {
      type Tag = Val<"HelperTag", { name: string }>;
      const named = (input: unknown): Result<{ name: string }> => {
        const { name } = input as { name?: unknown };
        return typeof name === "string"
          ? { ok: true, value: { name } }
          : { ok: false, error: "name must be a string" };
      };
      // Stands in for a helper that takes a schema.
      const by =
        <O>(parse: (input: unknown) => Result<O>) =>
        <V>(input: Readonly<O>, sealed: () => V): Result<V> => {
          const parsed = parse(input);
          return parsed.ok ? { ok: true, value: sealed() } : parsed;
        };

      test("`seal`, `create` and `patch` return the Val in the helper's return type", () => {
        const Tag = Val.companion<Tag>()
          .implSeal(by(named))
          .implCreate(() => ({ name: "new" }))
          .build();

        expectTypeOf(Tag.seal).parameters.toEqualTypeOf<[SeedOf<Tag>]>();
        expectTypeOf(Tag.seal).returns.toEqualTypeOf<Result<Tag>>();
        expectTypeOf(Tag.create).returns.toEqualTypeOf<Result<Tag>>();
        expect(Tag.seal({ name: "a" })).toEqual({ ok: true, value: { name: "a" } });
        const patched = Tag.patch(Val.of<Tag>({ name: "a" }), (d) => {
          d.name = "b";
        });
        expectTypeOf(patched).toEqualTypeOf<Result<Tag>>();
        expect(patched).toEqual({ ok: true, value: { name: "b" } });
      });

      test("a helper whose output is not the payload is rejected", () => {
        const counted = (): Result<{ name: number }> => ({ ok: true, value: { name: 1 } });
        Val.companion<Tag>()
          // @ts-expect-error `name` is a number
          .implSeal(by(counted))
          .build();
      });

      test("a helper's parameter and return are checked as a written seal's are", () => {
        const wide = <V>(_input: unknown, sealed: () => V): V => sealed();
        const later = <V>(_input: { readonly name: string }, sealed: () => V) =>
          Promise.resolve(sealed());
        Val.companion<Tag>()
          // @ts-expect-error a seal's parameter is the payload
          .implSeal(wide)
          .build();
        Val.companion<Tag>()
          // @ts-expect-error a seal is synchronous
          .implSeal(later)
          .build();
      });
    });

    test("a second parameter that is not the default seal is rejected, even an object of options", () => {
      Val.companion<User>()
        // @ts-expect-error `options` would receive the default seal
        .implSeal((u: SeedOf<User>, _options?: { strict?: boolean }) => u)
        .build();
    });

    test("an overload whose last signature does not take the payload is rejected", () => {
      function trimmed(u: SeedOf<User>, sealed: () => User): User;
      function trimmed(s: string): string;
      function trimmed(u: unknown): unknown {
        return u;
      }
      Val.companion<User>()
        // @ts-expect-error the companion's `seal` would return the string
        .implSeal(trimmed)
        .build();
    });

    test("a seal may take the default seal as an optional parameter", () => {
      const Optional = Val.companion<User>()
        .implSeal((_u, sealed?: () => User) => sealed?.())
        .build();

      const raw = { id: "a", name: "bob", nickname: undefined };
      expectTypeOf(Optional.seal(raw)).toEqualTypeOf<User | undefined>();
      expect(Optional.seal(raw)).toEqual(raw);
    });
  });

  describe("implCreate", () => {
    test("alone it still derives: the default seal is a payload function too", () => {
      type Point = Val<"Point", { x: number; y: number }>;
      const Point = Val.companion<Point>()
        .implCreate((x: number, y: number) => ({ x, y }))
        .build();

      const p = Point.create(1, 2);
      expect(p).toEqual({ x: 1, y: 2 });
      expectTypeOf(p).toEqualTypeOf<Point>();
      expect(
        Point.patch(p, (d) => {
          d.x = 3;
        }),
      ).toEqual({ x: 3, y: 2 });
    });

    test("what create returns is sealed: it is not a way past the seal", () => {
      type Score = Val<"Score", { points: number }>;
      const Score = Val.companion<Score>()
        .implSeal((s: SeedOf<Score>, sealed): Result<Score> =>
          s.points >= 0
            ? { ok: true, value: sealed() }
            : { ok: false, error: "points must not be negative" },
        )
        .implCreate((points: number) => ({ points }))
        .build();

      expect(Score.create(3)).toEqual({ ok: true, value: { points: 3 } });
      expect(Score.create(-1)).toEqual({ ok: false, error: "points must not be negative" });
      expectTypeOf(Score.create(1)).toEqualTypeOf<Result<Score>>();
    });

    test("nocopy preserves Result behavior and adopts the created payload", () => {
      type Score = Val<"NocopyScore", { points: number }>;
      let created: SeedOf<Score> | undefined;
      let calls = 0;
      const Score = Val.companion<Score>()
        .implSeal((seed, sealed): Result<Score> =>
          seed.points >= 0
            ? { ok: true, value: sealed() }
            : { ok: false, error: "points must not be negative" },
        )
        .implCreate((points: number) => {
          calls += 1;
          return (created = { points });
        })
        .build();

      const copied = Score.create(1);
      expect(copied.ok).toBe(true);
      expect(copied.ok && copied.value).not.toBe(created);

      const adopted = Score.create.nocopy(2);
      expect(adopted.ok).toBe(true);
      expect(adopted.ok && adopted.value).toBe(created);
      expect(calls).toBe(2);
      expectTypeOf(Score.create.nocopy).returns.toEqualTypeOf<Result<Score>>();
      expectTypeOf(Score.seal.nocopy).parameters.toEqualTypeOf<[SeedOf<Score>]>();

      expect(Score.create.nocopy(-1)).toEqual({
        ok: false,
        error: "points must not be negative",
      });

      const valid = { points: 3 } as const;
      const sealed = Score.seal.nocopy(valid);
      expect(sealed.ok).toBe(true);
      expect(sealed.ok && sealed.value).toBe(valid);
      expect(Score.seal.nocopy({ points: -1 })).toEqual({
        ok: false,
        error: "points must not be negative",
      });
    });

    test("create and seal compose: with re-seals, never re-running create", () => {
      type Member = Val<"Member", { id: string; name: string }>;
      type Fields = Omit<SeedOf<Member>, "id">;

      let created = 0;
      const Member = Val.companion<Member>()
        .implSeal((_m: SeedOf<Member>, sealed) => sealed())
        .implCreate((f: Fields): SeedOf<Member> => {
          created += 1;
          return { id: `id-${created}`, ...f };
        })
        .build();

      const m = Member.create({ name: "bob" });
      expect(m).toEqual({ id: "id-1", name: "bob" });

      const renamed = Member.patch(m, (d) => {
        d.name = "sue";
      });
      expect(renamed).toEqual({ id: "id-1", name: "sue" });
      expect(created).toBe(1);
      expectTypeOf(renamed).toEqualTypeOf<Member>();
    });

    test("a generic function returns the payload for its constraint, not only for `never`", () => {
      type Member = Val<"GenericMember", { id: string; role: "admin" | "guest" }>;
      const builder = Val.companion<Member>();
      // @ts-expect-error `object` has no `role`
      builder.implCreate(<F extends object>(f: F) => ({ ...f, id: "1" }));
      const copy = <T>(value: T): { [K in keyof T]: T[K] } => value;
      // @ts-expect-error nor has a mapped type over it
      builder.implCreate(<F extends object>(f: F) => copy({ ...f, id: "1" }));

      const Member = builder
        .implCreate(<F extends { role: "admin" | "guest" }>(f: F) => ({ ...f, id: "1" }))
        .build();
      expectTypeOf(Member.create).parameters.toEqualTypeOf<[f: { role: "admin" | "guest" }]>();
    });

    test("the payload may hold a type parameter of the function around the chain", () => {
      type Member = Val<"OuterMember", { id: string; role: "admin" | "guest" }>;
      const withRole = <R extends "admin" | "guest">(role: R) =>
        Val.companion<Member>().implCreate((id: string) => ({ id, role }));
      expectTypeOf(withRole).toBeFunction();
    });

    test("an unannotated parameter takes the type of its default", () => {
      type Member = Val<"DefaultMember", { id: string; role: "admin" | "guest" }>;
      const Member = Val.companion<Member>()
        .implCreate((id = "1") => ({ id, role: "guest" }))
        .build();
      expectTypeOf(Member.create).parameters.toEqualTypeOf<[id?: string | undefined]>();
    });

    test("a function whose type is a type parameter is accepted", () => {
      const withCreate = <F extends (name: string) => SeedOf<User>>(create: F) =>
        Val.companion<User>().implCreate(create).build();
      const Named = withCreate((name) => ({ id: "1", name, nickname: undefined }));
      expectTypeOf(Named.create).parameters.toEqualTypeOf<[name: string]>();
    });

    test("the last overload returns the payload", () => {
      type Member = Val<"OverloadMember", { id: string }>;
      const builder = Val.companion<Member>();
      function loose(id: string): { id: string };
      function loose<T>(value: T): T;
      function loose(value: unknown) {
        return value;
      }
      // @ts-expect-error the last overload returns its argument
      builder.implCreate(loose);

      // In each pair, one signature is assignable to the other.
      type Wider = { (x: { a: 1 }): unknown; <T>(x: T): T };
      type Longer = { <T>(x: T, y?: 1): T; <T>(x: T): T };
      type Narrower = { (x: string | number): { id: string }; (x: string): unknown };
      type SameInput = { (x: string): { id: string }; (y: string): unknown };
      const wider: Wider = <T>(x: T) => x;
      const longer: Longer = <T>(x: T) => x;
      const narrower: Narrower = (x: string | number) => ({ id: String(x) });
      // @ts-expect-error the last overload returns its argument
      builder.implCreate(wider);
      // @ts-expect-error here too
      builder.implCreate(longer);
      const sameInput: SameInput = (x: string) => ({ id: x });
      // @ts-expect-error the last overload returns `unknown`
      builder.implCreate(narrower);
      // @ts-expect-error here too
      builder.implCreate(sameInput);

      function either(id: string): { id: string };
      function either(id: number, suffix: string): { id: string };
      function either(id: string | number, suffix = "") {
        return { id: `${id}${suffix}` };
      }
      const Member = builder.implCreate(either).build();
      expectTypeOf(Member.create).parameters.toEqualTypeOf<[id: number, suffix: string]>();
    });

    test("a union of functions with different parameters is accepted", () => {
      type Member = Val<"UnionMember", { id: string }>;
      const byText = (id: string) => ({ id });
      const byNumber = (id: number) => ({ id: String(id) });
      Val.companion<Member>().implCreate(Math.random() < 0.5 ? byText : byNumber);
    });

    test("a literal in the returned payload keeps its type", () => {
      type Member = Val<"LiteralMember", { id: string; role: "admin" | "guest" }>;
      Val.companion<Member>().implCreate((id: string) => ({ id, role: "guest" }));
    });

    describe("noseal", () => {
      type SectionId = Val<"SectionId", string>;
      const hex = (text: string, sealed: () => SectionId): SectionId | undefined =>
        /^[0-9a-f]{8}$/.test(text) ? sealed() : undefined;

      test("create returns the Val, not what the seal returns", () => {
        const SectionId = Val.companion<SectionId>()
          .implSeal((_text, sealed): Result<SectionId> => ({ ok: true, value: sealed() }))
          .implCreate.noseal(() => "0123abcd")
          .build();

        expect(SectionId.create()).toBe("0123abcd");
        expectTypeOf(SectionId.create).returns.toEqualTypeOf<SectionId>();
      });

      test("throws in development when the seal rejects the created payload", () => {
        const rejected = Val.companion<SectionId>()
          .implSeal(hex)
          .implCreate.noseal(() => "not hex")
          .build();

        const message = /payload from `\.implCreate\.noseal`/;
        expect(() => rejected.create()).toThrow(message);
        expect(() => rejected.create.nocopy()).toThrow(message);
      });

      test("throws in development when the seal changes the created payload", () => {
        type Reading = Val<"NosealReading", { n: number }>;
        const Reading = Val.companion<Reading>()
          .implSeal((r, sealed) => {
            (r as { n: number }).n += 1;
            return sealed();
          })
          .implCreate.noseal(() => ({ n: 1 }))
          .build();

        expect(() => Reading.create()).toThrow(/changed while the custom seal was running/);
      });

      test("nocopy adopts the created payload", () => {
        type Doc = Val<"NosealAdopted", { label: string }>;
        let created: SeedOf<Doc> | undefined;
        const Doc = Val.companion<Doc>()
          .implSeal((_d, sealed): Doc | undefined => sealed())
          .implCreate.noseal(() => (created = { label: "x" }))
          .build();

        expect(Doc.create.nocopy()).toBe(created);
        expect(Doc.create()).not.toBe(created);
      });

      test("create takes no arguments", () => {
        const builder = Val.companion<SectionId>();
        // @ts-expect-error a required argument would reach the payload unsealed
        builder.implCreate.noseal((text: string) => text);
        // @ts-expect-error an optional one too
        builder.implCreate.noseal((text?: string) => text ?? "0123abcd");
        // @ts-expect-error and a rest parameter
        builder.implCreate.noseal((...texts: string[]) => texts.join(""));
        // @ts-expect-error nor return another payload
        builder.implCreate.noseal(() => 5);
      });
    });
  });

  describe("Unpatchable", () => {
    type Account = Val<"app/Account", { id: string; owner: string; note: string }>;
    type Fields = Omit<SeedOf<Account>, "id">;

    // The counter is closed over per companion, so a test never reads another test's ids.
    const account = () => {
      let created = 0;
      return Val.companion<Account>()
        .option<Unpatchable<"id">>()
        .implSeal((a, sealed) => (a.owner ? sealed() : undefined))
        .implCreate((f: Fields): SeedOf<Account> => {
          created += 1;
          return { id: `id-${created}`, ...f };
        })
        .build();
    };

    test("create generates the id, and `patch` preserves it", () => {
      const Account = account();
      const a = Account.create({ owner: "bob", note: "" }) as Account;
      expect(a.id).toBe("id-1");

      // still `id-1`, so neither path re-ran create
      const b = Account.patch(a, (d) => {
        d.owner = "sue";
      });
      expect(b).toEqual({ id: "id-1", owner: "sue", note: "" });
    });

    test("the id is read-only in the draft", () => {
      const Account = account();
      const a = Account.create({ owner: "bob", note: "" }) as Account;
      Account.patch(a, (d) => {
        // @ts-expect-error id is not patchable
        d.id = "forged";
      });
    });

    test("keys must exist on the payload", () => {
      // @ts-expect-error there is no such field
      Val.companion<Account>().option<Unpatchable<"nope">>();
      // @ts-expect-error nor beside another option
      Val.companion<Account>().option<Private<"seal"> | Unpatchable<"nope">>();
    });

    test("takes no `any`", () => {
      // oxlint-disable-next-line no-explicit-any -- the case under test
      type Loose = Unpatchable<any>;
      expectTypeOf<Loose>().toEqualTypeOf<Invalid<"`Unpatchable` takes key names, not `any`">>();
      // @ts-expect-error `Unpatchable` takes key names
      Val.companion<Account>().option<Loose>();
    });

    // An intersection of two would collapse to `never` and take nothing out.
    test("the keys of every `Unpatchable` are read-only in a union", () => {
      const Account = Val.companion<Account>()
        .option<Unpatchable<"id"> | Unpatchable<"owner">>()
        .build();
      Account.patch(Account.seal({ id: "a", owner: "bob", note: "" }), (d) => {
        d.note = "n";
        // @ts-expect-error id is not patchable
        d.id = "b";
        // @ts-expect-error nor is owner
        d.owner = "sue";
      });
    });

    test("restricts the `patch` of every step that receives it", () => {
      type Named = Trait<"PatchNamed", { id: string }, { label: (self: Self) => string }>;
      const Named = Trait.companion<Named>().build();
      type Guest = Val<"PatchGuest", { note: string }, Named>;
      const Guest = Val.companion<Guest>()
        .option<Unpatchable<"id">>()
        .impl(({ patch }) => ({
          noted: (g, note: string) =>
            patch(g, (d) => {
              d.note = note;
            }),
          forged: (g) =>
            patch(g, (d) => {
              // @ts-expect-error id is not patchable
              d.id = "forged";
            }),
        }))
        .implTrait(Named, ({ patch }) => ({
          label: (g) =>
            patch(g, (d) => {
              // @ts-expect-error nor in a trait's step
              d.id = "forged";
            }).id,
        }))
        .implAssoc(({ patch }) => ({
          cleared: (g: Guest) =>
            patch(g, (d) => {
              // @ts-expect-error nor in `implAssoc`
              d.id = "";
            }),
        }))
        .build();
      const g = Guest.seal({ id: "a", note: "" });

      expect(Guest.noted(g, "n")).toEqual({ id: "a", note: "n" });
    });

    test("`option` comes once, before every step that registers something", () => {
      const b = Val.companion<Account>();
      type Late = Invalid<"write `.option` once, before the steps it restricts">;

      expectTypeOf(b.option<Unpatchable<"id">>().option).toEqualTypeOf<Late>();
      expectTypeOf(b.implSeal((_a, sealed) => sealed()).option).toEqualTypeOf<Late>();
      expectTypeOf(
        b.implCreate(() => ({ id: "", owner: "", note: "" })).option,
      ).toEqualTypeOf<Late>();
      expectTypeOf(
        b.implCreate.noseal(() => ({ id: "", owner: "", note: "" })).option,
      ).toEqualTypeOf<Late>();
      const generic = <F extends (id: string) => { id: string; owner: string; note: string }>(
        f: F,
      ) => b.implCreate(f).option;
      expectTypeOf(generic).returns.toEqualTypeOf<Late>();
      expectTypeOf(b.impl(() => ({ named: (a) => a.owner })).option).toEqualTypeOf<Late>();
      expectTypeOf(b.implAssoc(() => ({ one: () => 1 })).option).toEqualTypeOf<Late>();

      type Named = Trait<"LateNamed", { id: string }, { label: (self: Self) => string }>;
      const Named = Trait.companion<Named>().build();
      type Guest = Val<"LateGuest", { n: number }, Named>;
      const traited = Val.companion<Guest>().implTrait(Named, () => ({ label: (g) => g.id }));
      expectTypeOf(traited.option).toEqualTypeOf<Late>();
    });

    test("anything but an option is rejected", () => {
      const b = Val.companion<Account>();
      // @ts-expect-error a key alone is not an option
      b.option<"id">();
      // @ts-expect-error nor beside one
      b.option<Private<"seal"> | "id">();
      // @ts-expect-error name an option
      b.option();
      // @ts-expect-error two `Private`s joined with `&` are `never`
      b.option<Private<"seal"> & Private<"create">>();
      // @ts-expect-error nor another option with one
      b.option<Private<"seal"> & Unpatchable<"id">>();
      // @ts-expect-error `&` keeps only the names both hold, so `seal` would stay
      b.option<Private<"seal" | "create"> & Private<"create">>();
      // @ts-expect-error the same for keys
      b.option<Unpatchable<"id" | "owner"> & Unpatchable<"id">>();
      // @ts-expect-error nor inside a union
      b.option<Unpatchable<"note"> | (Private<"seal" | "create"> & Private<"create">)>();
      // oxlint-disable-next-line no-explicit-any -- the case under test
      type Loose = any;
      // @ts-expect-error the option cannot be `any`
      b.option<Loose>();
    });
  });

  describe("Private", () => {
    type Account = Val<"SealedAccount", { id: string; owner: string }>;
    const Account = Val.companion<Account>()
      .option<Private<"seal">>()
      .implSeal((a, sealed) => (a.owner ? sealed() : undefined))
      .implCreate((owner: string) => ({ id: "a1", owner }))
      .build();

    test("hides every name, in one `Private` or a union of them", () => {
      const b = Val.companion<Account>();
      const fromOwner = (owner: string) => ({ id: "a1", owner });
      const One = b.option<Private<"seal" | "create">>().implCreate(fromOwner).build();
      const Joined = b.option<Private<"seal"> | Private<"create">>().implCreate(fromOwner).build();

      expectTypeOf(One).not.toHaveProperty("seal");
      expectTypeOf(One).not.toHaveProperty("create");
      expectTypeOf(Joined).not.toHaveProperty("seal");
      expectTypeOf(Joined).not.toHaveProperty("create");
    });

    test("takes a member off the companion, and a later step still receives it", () => {
      const Named = Val.companion<Account>()
        .option<Private<"trimmed" | "named">>()
        .implCreate((owner: string) => ({ id: "a1", owner }))
        .impl(() => ({ trimmed: (a) => a.owner.trim() }))
        .implAssoc(({ create }) => ({ named: (owner: string) => create(owner) }))
        .impl(({ named, trimmed }) => ({ tidy: (a) => named(trimmed(a)) }))
        .build();

      expectTypeOf(Named).not.toHaveProperty("trimmed");
      expectTypeOf(Named).not.toHaveProperty("named");
      expect(Named.tidy(Named.seal({ id: "a", owner: " bob " }))).toEqual({
        id: "a1",
        owner: "bob",
      });
    });

    test("hides a member that a later step registers", () => {
      const Named = Val.companion<Account>()
        .option<Private<"seal" | "named" | "trimmed">>()
        .implCreate((owner: string) => ({ id: "a1", owner }))
        .implAssoc(({ create }) => ({ named: (owner: string) => create(owner) }))
        .impl(() => ({ trimmed: (a) => a.owner.trim() }))
        .impl(({ named, trimmed }) => ({ tidy: (a) => named(trimmed(a)) }))
        .build();

      expectTypeOf(Named).not.toHaveProperty("seal");
      expectTypeOf(Named).not.toHaveProperty("named");
      expectTypeOf(Named).not.toHaveProperty("trimmed");
      expect(Named.tidy(Named.create(" bob "))).toEqual({ id: "a1", owner: "bob" });
    });

    test("`build` rejects a name that no step registered, and names it", () => {
      const b = Val.companion<Account>()
        .option<Private<"greet" | "wave">>()
        .impl(() => ({ greet: (a) => a.owner }));

      // @ts-expect-error `wave` is not registered
      b.build();
      expectTypeOf(b.build).toEqualTypeOf<
        Invalid<'no step registers the member "wave" that `Private` hides'>
      >();
      expectTypeOf(b.implAssoc(() => ({ wave: () => 1 })).build).toBeFunction();
    });

    test("`build` rejects a private `create` that `implCreate` did not register", () => {
      const b = Val.companion<Account>().option<Private<"create">>();
      // @ts-expect-error a Val has no default `create`
      b.build();
      b.implCreate.noseal(() => ({ id: "a1", owner: "bob" })).build();

      type Stock = Val.Record<"UncreatedStock", { [key: string]: number }>;
      // @ts-expect-error nor has a record
      Val.Record.companion<Stock>().option<Private<"create">>().build();
    });

    test("`option` rejects a name that no step can register", () => {
      const b = Val.companion<Account>();
      // @ts-expect-error `patch` is the library's
      b.option<Private<"patch">>();
      // @ts-expect-error nor beside a name that a step can register
      b.option<Private<"greet" | "patch">>();
      // @ts-expect-error the same beside a name it can hide
      b.option<Private<"seal"> | Private<"dyn">>();
      // @ts-expect-error a wide `string` names no member
      b.option<Private<string>>();
    });

    test("one `Private` hides the seal, `create` and members", () => {
      const Named = Val.companion<Account>()
        .option<Private<"seal" | "create" | "trimmed">>()
        .implCreate((owner: string) => ({ id: "a1", owner }))
        .implAssoc(({ create }) => ({ named: (owner: string) => create(owner) }))
        .impl(() => ({ trimmed: (a) => a.owner.trim() }))
        .impl(({ named, trimmed }) => ({ tidy: (a) => named(trimmed(a)) }))
        .build();

      expectTypeOf(Named).not.toHaveProperty("seal");
      expectTypeOf(Named).not.toHaveProperty("create");
      expectTypeOf(Named).not.toHaveProperty("trimmed");
      expect(Named.tidy(Named.named(" bob "))).toEqual({ id: "a1", owner: "bob" });
    });

    test("one `Private` hides the seal and more than 25 members", () => {
      type Digit = 0 | 1 | 2 | 3 | 4;
      type Name = `m${Digit}${Digit}` | "last";
      const members = {} as Record<Name, () => number>;

      const byHand = Val.companion<Account>()
        .option<Private<"seal" | Name>>()
        .implAssoc(() => members)
        .build();
      const plugged = Val.companion<Account>()
        .use((b) => b.option<Private<"seal" | Name>>().implAssoc(() => members))
        .build();

      expectTypeOf(byHand).not.toHaveProperty("seal");
      expectTypeOf(plugged).not.toHaveProperty("seal");
    });

    test("does not hide a trait's member, which `dyn` still reaches", () => {
      type Greets = Trait<"PrivateGreets", { owner: string }, { greet: (self: Self) => string }>;
      const Greets = Trait.companion<Greets>().build();
      type Guest = Val<"PrivateGuest", { id: string }, Greets>;

      const guest = Val.companion<Guest>();

      // @ts-expect-error the trait's
      guest.option<Private<"greet">>();
      // @ts-expect-error the same before `implTrait`
      Val.companion<Guest>().option<Private<"greet">>();
    });

    test("a trait's step receives a member that `option` hides", () => {
      type Greets = Trait<"HiddenGreets", { owner: string }, { greet: (self: Self) => string }>;
      const Greets = Trait.companion<Greets>().build();
      type Guest = Val<"HiddenGuest", { id: string }, Greets>;
      const Guest = Val.companion<Guest>()
        .option<Private<"trimmed">>()
        .impl(() => ({ trimmed: (g) => g.owner.trim() }))
        .implTrait(Greets, ({ trimmed }) => ({ greet: (g) => `hi ${trimmed(g)}` }))
        .build();

      expectTypeOf(Guest).not.toHaveProperty("trimmed");
      expect(Guest.greet(Guest.seal({ id: "g", owner: " bob " }))).toBe("hi bob");
    });

    test("takes a record's member off its companion", () => {
      type Stock = Val.Record<"PrivateStock", { [key: string]: number }>;
      const Stock = Val.Record.companion<Stock>()
        .option<Private<"total">>()
        .impl(({ values }) => ({ total: (s) => values(s).reduce((a, b) => a + b, 0) }))
        .impl(({ total }) => ({ empty: (s) => total(s) === 0 }))
        .build();

      expectTypeOf(Stock).not.toHaveProperty("total");
      expect(Stock.empty(Stock.fromEntries([["a", 1]]))).toBe(false);
    });

    test("a step's function still receives a private `seal` and `create`", () => {
      const Held = Val.companion<Account>()
        .option<Private<"seal" | "create">>()
        .implSeal((a, sealed) => (a.owner ? sealed() : undefined))
        .implCreate((owner: string) => ({ id: "a1", owner }))
        .impl(({ seal, create }) => ({
          reowned: (a, owner: string) => seal({ id: a.id, owner }),
          again: (a) => create(a.owner),
        }))
        .build();
      const a = Val.of<Account>({ id: "a1", owner: "bob" });
      expect([Held.reowned(a, "sue"), Held.reowned(a, ""), Held.again(a)]).toEqual([
        { id: "a1", owner: "sue" },
        undefined,
        { id: "a1", owner: "bob" },
      ]);
    });

    test("`create` and `patch` still go through the seal", () => {
      expect(Account.create("")).toBeUndefined();
      const a = Account.create("bob") as Account;
      expect(
        Account.patch(a, (d) => {
          d.owner = "";
        }),
      ).toBeUndefined();
    });
  });

  describe("a private `create`", () => {
    type Token = Val<"HiddenToken", { value: string }>;
    const Token = Val.companion<Token>()
      .option<Private<"create">>()
      .implCreate(() => ({ value: "t" }))
      .build();

    test("takes `create` off the companion, and leaves `seal`", () => {
      expectTypeOf(Token).not.toHaveProperty("create");
      expect(Token.seal({ value: "v" })).toEqual({ value: "v" });
    });
  });

  describe("Private and Unpatchable together", () => {
    type Owned = Trait<"OptionOwned", { owner: string }, { owned: (self: Self) => string }>;
    const Owned = Trait.companion<Owned>().build();
    type Held = Val<"OptionHeld", { id: string }, Owned>;
    const held = () => Val.companion<Held>().option<Private<"seal"> | Unpatchable<"id">>();

    // Each step builds the companion's type again, so each has to pass the options on.
    test("hold through every later step", () => {
      const owned = (h: Held) => h.owner;
      const members = held()
        .implTrait(Owned, () => ({ owned }))
        .impl(() => ({ label: (h) => h.owner }))
        .build();
      const traits = held()
        .implTrait(Owned, () => ({ owned }))
        .build();
      const created = held()
        .implCreate.noseal(() => ({ id: "h1", owner: "bob" }))
        .implTrait(Owned, () => ({ owned }))
        .build();
      expectTypeOf(members.patch).toEqualTypeOf(traits.patch);
      expectTypeOf(created.patch).toEqualTypeOf(traits.patch);
      members.patch(created.create(), (h) => {
        // @ts-expect-error `id` is unpatchable
        h.id = "h2";
      });
      expectTypeOf(members).not.toHaveProperty("seal");
    });
  });

  describe("implTrait", () => {
    type Greetable = Trait<
      "Greetable",
      { name: string },
      {
        greet: (self: Self) => string;
        toWire: (self: Self, sep: string) => string;
        shout: Final<(self: Self) => string>;
      }
    >;
    const Greetable = Trait.companion<Greetable>()
      .impl(() => ({
        greet: (g) => `Hi, ${g.name}`, // a Val may replace this one
        shout: (g) => g.name.toUpperCase(), // declared Final: no Val may
      }))
      .build();

    type Member = Val<"Member", { id: string }, Greetable>;
    const Member = Val.companion<Member>()
      .implTrait(Greetable, () => ({
        toWire: (m, sep) => `${m.id}${sep}${m.name}`,
      }))
      .build();

    type Admin = Val<"Admin", { level: number }, Greetable>;
    const Admin = Val.companion<Admin>()
      .implTrait(Greetable, () => ({
        toWire: (a, sep) => `admin${sep}${a.name}`,
        greet: (a) => `Sir ${a.name}`,
      }))
      .build();

    const member = Val.of<Member>({ id: "a", name: "alice" });
    const admin = Val.of<Admin>({ name: "root", level: 9 });

    test("a member without a default is the Val's own", () => {
      expect(Member.toWire(member, ":")).toBe("a:alice");
    });

    test("a member with a default is taken unless implTrait passes one", () => {
      expect([Member.greet(member), Admin.greet(admin)]).toEqual(["Hi, alice", "Sir root"]);
    });

    test("an implementation reaching the companion names it and annotates its return", () => {
      const Wired = Val.companion<Member>()
        .implTrait(Greetable, () => ({
          toWire: (m, sep): string => `${Wired.seal.nocopy(m).id}${sep}${m.name}`,
        }))
        .build();
      expect(Wired.toWire(Wired.seal({ id: "a", name: "alice" }), ":")).toBe("a:alice");
    });

    test("a member without a default must be implemented", () => {
      Val.companion<Member>()
        // @ts-expect-error `toWire` is missing
        .implTrait(Greetable, () => ({}))
        .build();
    });

    test("an implementation has no `this`, which the type says", () => {
      Val.companion<Member>()
        .implTrait(Greetable, () => ({
          toWire(m, sep) {
            expectTypeOf(this).toEqualTypeOf<undefined>();
            return `${m.id}${sep}`;
          },
        }))
        .build();

      // Where the trait implemented every member, the function is optional.
      type Hello = Trait<"Hello", { name: string }, { hello: (self: Self) => string }>;
      const Hello = Trait.companion<Hello>()
        .impl(() => ({ hello: (h) => h.name }))
        .build();
      type Guest = Val<"Guest", Record<never, never>, Hello>;
      Val.companion<Guest>()
        .implTrait(Hello, () => ({
          hello(g) {
            expectTypeOf(this).toEqualTypeOf<undefined>();
            return g.name;
          },
        }))
        .build();
    });

    test("the function receives the same `seal`, `create` and `patch`", () => {
      const Patched = Val.companion<Member>()
        .implTrait(Greetable, ({ patch }) => ({
          toWire: (m, sep) =>
            patch(m, (d) => {
              d.name = sep;
            }).name,
        }))
        .build();
      expect(Patched.toWire(Patched.seal({ id: "a", name: "alice" }), ":")).toBe(":");
    });

    test("the members a trait leaves open must be passed", () => {
      // @ts-expect-error the members the trait leaves open are missing
      Val.companion<Member>().implTrait(Greetable).build();
    });

    test("the type must declare the trait", () => {
      type Plain = Val<"Plain", { id: string; name: string }>;
      Val.companion<Plain>()
        .implTrait(
          // @ts-expect-error the type does not declare this trait
          Greetable,
          () => ({ toWire: (p, sep) => `${p.id}${sep}` }),
        )
        .build();
    });

    test("the trait brings the fields it requires into the payload", () => {
      type Badge = Val<"Badge", { id: string }, Greetable>;
      const Badge = Val.companion<Badge>()
        .implTrait(Greetable, () => ({
          toWire: (b, sep) => `${b.id}${sep}${b.name}`,
        }))
        .build();
      expectTypeOf<SeedOf<Badge>>().toEqualTypeOf<{ readonly id: string; readonly name: string }>();
      // @ts-expect-error `name` is missing
      Badge.seal({ id: "b" });
      expect(Badge.greet(Badge.seal({ id: "b", name: "bob" }))).toBe("Hi, bob");

      type Bare = Val<"Bare", Record<never, never>, Greetable>;
      expectTypeOf<Bare>().toExtend<Impl<Greetable>>();
    });

    // A trait holds its shape deep-readonly, and `Val.unwrap` hands back a mutable copy.
    test("the fields come in as the trait wrote them, without readonly", () => {
      type Tagged = Trait<"Tagged", { tags: string[]; owner: User }>;
      type Post = Val<"Post", { id: string }, Tagged>;
      expectTypeOf<PayloadOf<Post>>().toEqualTypeOf<{
        id: string;
        tags: string[];
        owner: PayloadOf<User>;
      }>();

      const Post = Val.companion<Post>().build();
      const owner = { id: "u", name: "una", nickname: undefined };
      Post.seal({ id: "p", tags: [], owner: User.seal(owner) });
      // @ts-expect-error a record is not a User
      Post.seal({ id: "p", tags: [], owner });
    });

    test("the payload cannot declare a field the trait requires, whatever its type", () => {
      type Redeclared =
        Invalid<"a payload cannot redeclare the trait's field `name`; the trait already adds it">;
      // @ts-expect-error a payload cannot redeclare the trait's field `name`
      type Same = Val<"Same", { name: string }, Greetable>;
      // @ts-expect-error a payload cannot redeclare the trait's field `name`
      type Narrow = Val<"Narrow", { name: "root" }, Greetable>;
      // @ts-expect-error a payload cannot redeclare the trait's field `name`
      type Contrary = Val<"Contrary", { name: number }, Greetable>;
      expectTypeOf<VerdictOf<Same | Narrow | Contrary>>().toEqualTypeOf<Redeclared>();
    });

    // Reading both fields to intersect them would resolve the Val while it is being declared.
    test("a payload and its trait holding the Val under one key report the key", () => {
      type Sized = Trait<"RecHolder", { kids: Rec<Holder>[] }, { size: (self: Self) => number }>;
      // @ts-expect-error a payload cannot redeclare the trait's field `kids`
      type Holder = Val<"Holder", { kids: Rec<Holder>[]; n: number }, Sized>;
      expectTypeOf<VerdictOf<Holder>>().toEqualTypeOf<
        Invalid<"a payload cannot redeclare the trait's field `kids`; the trait already adds it">
      >();
    });

    test("a payload that is not a record cannot hold the fields", () => {
      type Rejected = Invalid<"the payload does not hold what the trait requires">;
      // @ts-expect-error the payload does not hold what the trait requires
      type Str = Val<"Str", string, Greetable>;
      // @ts-expect-error the payload does not hold what the trait requires
      type Strs = Val<"Strs", string[], Greetable>;
      expectTypeOf<VerdictOf<Str | Strs>>().toEqualTypeOf<Rejected>();
    });

    // Left to `implTrait`, the mistake answered "the type does not declare this trait" about a
    // trait the declaration names, and a payload holding neither shape had passed on the way.
    test("several traits are one intersection, and a union is rejected", () => {
      type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
      // @ts-expect-error declare several traits with `&`, not `|`
      type Either = Val<"Either", { id: string }, Greetable | Weighed>;
      expectTypeOf<Either>().not.toExtend<AnyVal>();
      // @ts-expect-error declare several traits with `&`, not `|`
      Val.companion<Either>().build();

      type Both = Val<"Both", Record<never, never>, Greetable & Weighed>;
      expectTypeOf<Both>().toExtend<AnyVal>();
    });

    test("create, seal and patch keep working beside a trait", () => {
      type Ticket = Val<"Ticket", { id: string }, Greetable>;
      const Ticket = Val.companion<Ticket>()
        .implSeal((_seed, sealed) => sealed())
        .implCreate((name: string) => ({ id: "t1", name, nickname: undefined }))
        .implTrait(Greetable, () => ({ toWire: (t, sep) => `${t.id}${sep}${t.name}` }))
        .build();
      const t = Ticket.create("alice");
      expect([
        t.id,
        Ticket.greet(t),
        Ticket.patch(t, (d) => {
          d.name = "bob";
        }).name,
      ]).toEqual(["t1", "Hi, alice", "bob"]);
    });

    test("equals stays the structural default", () => {
      expect(equals(member, Val.of<Member>({ name: "alice", id: "a" }))).toBe(true);
    });

    describe("a trait that implements nothing of its own", () => {
      type Wired = Trait<"Wired", { id: string }, { toWire: (self: Self, sep: string) => string }>;
      const Wired = Trait.companion<Wired>().build();
      type Row = Val<"Row", { n: number }, Wired>;

      test("is implemented through its companion all the same", () => {
        const Row = Val.companion<Row>()
          .implTrait(Wired, () => ({
            toWire: (r, sep) => `${r.id}${sep}${r.n}`,
          }))
          .build();
        expect(Row.toWire(Val.of<Row>({ id: "r", n: 1 }), ":")).toBe("r:1");
      });

      test("cannot be named as a type argument instead", () => {
        const toWire = (r: Row, sep: string) => r.id + sep;
        // @ts-expect-error implTrait takes the trait's companion, not a type argument
        Val.companion<Row>().implTrait<Wired>({ toWire }).build();
      });

      test("nor be left out, with its members passed alone", () => {
        // The message is the parameter type, so passing the literal is what pins the wording. A
        // `@ts-expect-error` alone cannot: the call errored before this message existed too.
        const unnamed = "pass the trait's companion, then the members it leaves open";
        const row = { toWire: (r: Row, sep: string) => `${r.id}${sep}` };
        // @ts-expect-error the members alone do not say which trait they implement
        Val.companion<Row>().implTrait(row).build();
        Val.companion<Row>().implTrait(unnamed);
      });
    });

    describe("a Final member", () => {
      test("every implementing companion answers to it, with the trait's own implementation", () => {
        expect([Member.shout(member), Admin.shout(admin)]).toEqual(["ALICE", "ROOT"]);
      });

      test("a Val cannot override it", () => {
        Val.companion<Member>()
          .implTrait(Greetable, () => ({
            toWire: (m, sep) => `${m.id}${sep}`,
            // @ts-expect-error a Final member is not the Val's to implement
            shout: (m: Member) => m.name,
          }))
          .build();
      });

      test("nor through a payload the excess property check does not read", () => {
        const carried = {
          toWire: (m: Member, sep: string) => `${m.id}${sep}`,
          shout: (m: Member) => m.name,
        };
        Val.companion<Member>()
          // @ts-expect-error a Final member is declared `never`, so a variable carries no override in
          .implTrait(Greetable, () => carried)
          .build();
      });

      test("a companion that skipped one cannot be implemented", () => {
        Val.companion<Member>()
          .implTrait(
            // @ts-expect-error this trait's companion has not implemented every member declared Final
            Trait.companion<Greetable>()
              .impl(() => ({ greet: (g: { name: string }) => g.name }))
              .build(),
            // Annotated because the first argument is the error: the implementation loses its
            // contextual type along with it. A healthy call needs neither annotation.
            () => ({ toWire: (m: Member, sep: string) => `${m.id}${sep}` }),
          )
          .build();
      });
    });

    describe("more than one trait", () => {
      type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
      const Weighed = Trait.companion<Weighed>()
        .impl(() => ({ heavy: (w) => w.kg > 10 }))
        .build();
      type Crate = Val<"Crate", { id: string }, Greetable & Weighed>;
      const Crate = Val.companion<Crate>()
        .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.id}${sep}${c.name}` }))
        .implTrait(Weighed)
        .build();
      const crate = Val.of<Crate>({ id: "c", name: "box", kg: 20 });

      test("a step keeps what the one before it registered", () => {
        expect([Crate.toWire(crate, ":"), Crate.greet(crate), Crate.heavy(crate)]).toEqual([
          "c:box",
          "Hi, box",
          true,
        ]);
      });

      test("a Final stays the trait's own, however many traits the Val implements", () => {
        expect(Crate.shout(crate)).toBe("BOX");
      });

      test("`build` is rejected until the companion implements each of them", () => {
        const none = Val.companion<Crate>();
        expectTypeOf(none.build).toEqualTypeOf<
          Invalid<
            | 'the companion does not implement the trait "Greetable"; add `.implTrait`'
            | 'the companion does not implement the trait "Weighed"; add `.implTrait`'
          >
        >();
        const half = none.implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.id}${sep}` }));
        expectTypeOf(half.build).toEqualTypeOf<
          Invalid<'the companion does not implement the trait "Weighed"; add `.implTrait`'>
        >();
        expectTypeOf(half.implTrait(Weighed).build).toBeFunction();
      });

      test("a member named after one of `Object.prototype` is missing when the chain does not add it", () => {
        type Numeric = Trait<"Numeric", { n: number }, { valueOf: (self: Self) => number }>;
        type Amount = Val<"Amount", { id: string }, Numeric>;
        expectTypeOf(Val.companion<Amount>().build).toEqualTypeOf<
          Invalid<'the companion does not implement the trait "Numeric"; add `.implTrait`'>
        >();
      });

      test("a record that does not list its keys does not implement them", () => {
        type Member = (c: Crate) => string;
        const start = Val.companion<Crate>();
        const wide: Record<string, Member> = {};
        const optional: Record<string, Member | undefined> = {};
        const pattern: Record<`${string}y`, Member> = {};
        expectTypeOf(start.impl(() => wide).build).toExtend<Invalid<string>>();
        expectTypeOf(start.impl(() => optional).build).toExtend<Invalid<string>>();
        const weighed = start.implTrait(Greetable, () => ({
          toWire: (c, sep) => `${c.id}${sep}`,
        }));
        expectTypeOf(weighed.impl(() => pattern).build).toExtend<Invalid<string>>();
        expectTypeOf(start.use((b) => b.impl(() => wide)).build).toExtend<Invalid<string>>();
      });

      test("nor does an optional member, whose key is listed", () => {
        const optional: { heavy?: (c: Crate) => boolean } = {};
        const start = Val.companion<Crate>().implTrait(Greetable, () => ({
          toWire: (c, sep) => `${c.id}${sep}`,
        }));
        // @ts-expect-error only `.implTrait` may add a trait's member
        const step = start.impl(() => optional);
        expectTypeOf(step.build).toEqualTypeOf<
          Invalid<'the companion does not implement the trait "Weighed"; add `.implTrait`'>
        >();
      });

      test("nor does it hide the ones the chain implements", () => {
        const wide: Record<string, (c: Crate) => string> = { zed: (c) => c.id };
        const Wide = Val.companion<Crate>()
          .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.id}${sep}` }))
          .implTrait(Weighed)
          .impl(() => wide)
          .build();
        expect(Wide.dyn<Weighed>(crate).heavy()).toBe(true);
      });

      // The error is on the member alone. `build` does not report a trait the chain implements.
      test("a member written wrong does not make an implemented trait missing", () => {
        const mistyped = Val.companion<Crate>()
          .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.id}${sep}` }))
          .implTrait(Weighed)
          .impl(() => ({
            // @ts-expect-error a member takes the Val first
            half: (n: number) => n / 2,
          }));
        expectTypeOf(mistyped.build).toBeFunction();
      });

      test("a trait with no members gives the companion no `dyn`, since there is nothing to box", () => {
        type Named = Trait<"Named", { name: string }>;
        const Named = Trait.companion<Named>().build();
        type Tagged = Val<"Tagged", { id: string }, Named>;
        const Bare = Val.companion<Tagged>().build();
        const Implemented = Val.companion<Tagged>().implTrait(Named).build();
        const tagged = Val.of<Tagged>({ id: "1", name: "a" });

        expectTypeOf(Bare).not.toHaveProperty("dyn");
        expectTypeOf(Implemented).not.toHaveProperty("dyn");
        expect("dyn" in Bare).toBe(false);
        // @ts-expect-error the type has no `dyn`, whether or not `.implTrait(Named)` was called
        expect(() => Bare.dyn<Named>(tagged)).toThrow(TypeError);
      });

      test("beside a trait with members, one without cannot be boxed", () => {
        type Named = Trait<"Named", { name: string }>;
        const Named = Trait.companion<Named>().build();
        type Mixed = Val<"Mixed", { id: string }, Greetable & Named>;
        const Mixed = Val.companion<Mixed>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          .implTrait(Named)
          .build();
        const mixed = Val.of<Mixed>({ id: "1", name: "a" });

        expect(Mixed.dyn<Greetable>(mixed).greet()).toBe("Hi, a");
        // @ts-expect-error a trait with no members is never implemented
        Mixed.dyn<Named>(mixed);
        // @ts-expect-error nor boxed together with one that has members
        Mixed.dyn<Greetable & Named>(mixed);
        // The reason is the trait's, so it does not tell the caller to call `.implTrait`.
        expectTypeOf<Parameters<typeof Mixed.dyn<Named>>[0]>().toEqualTypeOf<
          Invalid<"a trait with no members has nothing to box">
        >();
        expectTypeOf<Parameters<typeof Mixed.dyn<Greetable & Named>>[0]>().toEqualTypeOf<
          Invalid<"a trait with no members has nothing to box">
        >();
      });

      test("but the same trait cannot be implemented twice", () => {
        Val.companion<Crate>()
          .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.id}${sep}` }))
          // @ts-expect-error another member already answers to one of these names
          .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.name}${sep}` }));
      });

      test("two traits on one Val may not answer to the same name", () => {
        type Other = Trait<
          "Other",
          { name: string },
          { toWire: (self: Self, sep: string) => number }
        >;
        // The declaration is rejected, since no companion could implement both.
        // @ts-expect-error two traits declare a member named `toWire`
        type Twice = Val<"Twice", { id: string; name: string }, Greetable & Other>;
        expectTypeOf<VerdictOf<Twice>>().toEqualTypeOf<
          Invalid<"two traits declare a member named `toWire`">
        >();
      });

      test("but a member may take a name another trait requires as a field", () => {
        type Tagged = Trait<"Tagged", { tag: string }, { size: (self: Self) => number }>;
        const Tagged = Trait.companion<Tagged>()
          .impl(() => ({ size: (t) => t.tag.length }))
          .build();
        type Labelled = Trait<"Labelled", { name: string }, { tag: (self: Self) => string }>;
        const Labelled = Trait.companion<Labelled>()
          .impl(() => ({ tag: (l) => l.name }))
          .build();
        type Parcel = Val<"Parcel", Record<never, never>, Tagged & Labelled>;
        // A field's name is free: the box holds the value apart from the members.
        const Parcel = Val.companion<Parcel>().implTrait(Tagged).implTrait(Labelled).build();
        const parcel = Parcel.seal({ name: "p", tag: "fragile" });
        expect([Parcel.tag(parcel), Parcel.dyn<Labelled>(parcel).tag()]).toEqual(["p", "p"]);
        expectTypeOf<Takes<Parcel, Labelled, { size: unknown }, "ok">>().toEqualTypeOf<"ok">();
      });

      test("nor to the same final", () => {
        type Yelling = Trait<"Yelling", { name: string }, { shout: Final<(self: Self) => string> }>;
        // @ts-expect-error two traits declare a member named `shout`
        type Crier = Val<"Crier", { id: string; name: string }, Greetable & Yelling>;
        expectTypeOf<VerdictOf<Crier>>().toEqualTypeOf<
          Invalid<"two traits declare a member named `shout`">
        >();
      });

      test("but they may require the same field", () => {
        type Weighing = Trait<"Weighing", { name: string }, { kilos: (self: Self) => number }>;
        const Weighing = Trait.companion<Weighing>()
          .impl(() => ({ kilos: (_w) => 0 }))
          .build();
        type Parcel = Val<"Parcel", { id: string }, Greetable & Weighing>;
        const Parcel = Val.companion<Parcel>()
          .implTrait(Greetable, () => ({ toWire: (p, sep) => `${p.id}${sep}` }))
          .implTrait(Weighing)
          .build();
        const p = Val.of<Parcel>({ id: "p", name: "box" });
        expect([Parcel.greet(p), Parcel.kilos(p)]).toEqual(["Hi, box", 0]);
      });

      test("unless no payload satisfies both", () => {
        type Sized = Trait<"Sized", { name: number }, { half: (self: Self) => number }>;
        // @ts-expect-error no value fits every declaration of `name`
        type Both = Val<"Both", { id: string }, Greetable & Sized>;
        expectTypeOf<VerdictOf<Both>>().toEqualTypeOf<
          Invalid<"no value fits every declaration of `name`">
        >();
      });
    });

    describe("names", () => {
      // Every message is the parameter type, so passing the type itself is what pins the wording.
      const taken = null! as Invalid<"this name is already taken">;

      test("a companion may not grow a function over a member", () => {
        Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          // @ts-expect-error this name is already taken
          .impl(() => ({ greet: (m) => `yo ${m.name}` }))
          .build();
        Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          .impl(() => ({ greet: taken }))
          .build();
      });

      test("nor may a trait's member take a name `impl` took before it", () => {
        Val.companion<Member>()
          // @ts-expect-error this name is already taken
          .impl(() => ({ greet: (m) => m.name }))
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          .build();
        expectTypeOf<
          Takes<Member, Greetable, { greet: unknown }, "ok">
        >().toEqualTypeOf<"another member already answers to one of these names">();
      });

      test("nor over a final function", () => {
        Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          // @ts-expect-error this name is already taken
          .impl(() => ({ shout: (m) => m.name }))
          .build();
      });

      // A string key here once overwrote the record `dyn` reads.
      test("but may take any string the library once kept", () => {
        const Kept = Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          .impl(() => ({ __valof_traits: (m) => m.name }))
          .build();
        expect([Kept.__valof_traits(member), Kept.dyn<Greetable>(member).greet()]).toEqual([
          "alice",
          "Hi, alice",
        ]);
      });

      test("but may take a step's name: the companion holds no step", () => {
        const Stepped = Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          .impl(() => ({
            impl: (m) => m.id,
            implTrait: (m) => m.name,
            implCreate: (m) => m.id,
            build: (m) => m.name,
          }))
          .build();
        expect([Stepped.impl(member), Stepped.build(member)]).toEqual(["a", "alice"]);
      });

      test("but may take `nocopy`: the seal holds that one, not the companion", () => {
        const Copied = Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          .impl(() => ({ nocopy: (m) => m.name }))
          .build();
        expect(Copied.nocopy(member)).toBe("alice");
      });

      // The companion becomes a thenable, and the caller is responsible for avoiding that.
      test("but may take `then`", () => {
        const Thenable = Val.companion<Member>()
          .implTrait(Greetable, () => ({ toWire: (m, sep) => `${m.id}${sep}` }))
          // oxlint-disable-next-line no-thenable -- accepting it is what this test reads
          .impl(() => ({ then: (m: Member) => m.name }))
          .build();
        expect(Thenable.then(member)).toBe("alice");
      });
    });
  });
});
