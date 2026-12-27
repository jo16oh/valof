import { describe, expect, expectTypeOf, test } from "vite-plus/test";

import type { AnyEnum, DeclarableShared, DeclarableVariants } from "./enum.ts";
import {
  Enum,
  Trait,
  Val,
  type Dyn,
  type Final,
  type Impl,
  type Payload,
  type Rec,
  type Self,
} from "./index.ts";
import { Shared } from "./keys.ts";
import type { AnyTrait, DeclarableShape, LoneTrait, OneTrait, VerdictOf } from "./trait.ts";
// `Wired` is not published from the entry point.
import type { Allowed, Invalid, Verdict, Wired } from "./val.ts";

/** What a Val's payload rules make of it: the payload, or the messages in place of what breaks one. */
type ValVerdictOf<V> = V extends Verdict<infer X> ? X : never;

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

type User = Val<"User", { id: string }, Greetable>;
const User = Val.companion<User>()
  .implTrait(Greetable, () => ({
    toWire: (u, sep) => `${u.id}${sep}${u.name}`,
  }))
  .build();

type Admin = Val<"Admin", { level: number }, Greetable>;
const Admin = Val.companion<Admin>()
  .implTrait(Greetable, () => ({
    toWire: (a, sep) => `admin${sep}${a.name}`,
    greet: (a) => `Sir ${a.name}`,
  }))
  .build();

const USER = Val.of<User>({ id: "a", name: "alice" });
const ADMIN = Val.of<Admin>({ name: "root", level: 9 });

describe("Trait", () => {
  describe("members", () => {
    test("Self resolves to the Val, with no annotation at the implementation", () => {
      // `Parameters` reads the last signature, which is the data-first one.
      expectTypeOf<Parameters<typeof User.toWire>>().toEqualTypeOf<[self: User, sep: string]>();
      expectTypeOf<ReturnType<typeof User.toWire>>().toEqualTypeOf<string>();
    });

    test("a member has no `this`", () => {
      Trait.companion<Greetable>()
        .impl(() => ({
          shout(g) {
            expectTypeOf(this).toEqualTypeOf<undefined>();
            return g.name.toUpperCase();
          },
        }))
        .build();
    });

    test("a member cannot return Self", () => {
      // @ts-expect-error a trait member cannot return Self
      type Unsafe = Trait<"Unsafe", { n: number }, { grow: (self: Self) => Self }>;
      // @ts-expect-error a trait member cannot return Self
      Trait.companion<Unsafe>()
        .impl(() => ({}))
        .build();
    });

    test("Self is a member's first parameter alone", () => {
      // @ts-expect-error Self can only be a member's first parameter
      type Same = Trait<"Same", { n: number }, { same: (self: Self, other: Self) => boolean }>;
      // @ts-expect-error a box would let `other` be another Val
      Trait.companion<Same>()
        .impl(() => ({}))
        .build();

      type Among = Trait<
        "Among",
        { n: number },
        // @ts-expect-error Self can only be a member's first parameter
        { among: (self: Self, others: readonly Self[]) => boolean }
      >;
      // @ts-expect-error an array cannot hide Self
      Trait.companion<Among>()
        .impl(() => ({}))
        .build();

      type Visit = Trait<
        "Visit",
        { n: number },
        // @ts-expect-error Self can only be a member's first parameter
        { visit: (self: Self, f: (others: readonly Self[]) => void) => void }
      >;
      // @ts-expect-error a callback's parameter cannot hide Self
      Trait.companion<Visit>()
        .impl(() => ({}))
        .build();
    });

    test("another parameter reads the fields through Payload", () => {
      type Same = Trait<
        "Same",
        { n: number },
        { same: (self: Self, other: Payload<{ n: number }>) => boolean }
      >;
      const Same = Trait.companion<Same>()
        .impl(() => ({ same: (s, other) => s.n === other.n }))
        .build();
      type Meter = Val<"Meter", Record<never, never>, Same>;
      const Meter = Val.companion<Meter>().implTrait(Same).build();
      type Gauge = Val<"Gauge", { unit: string }, Same>;
      const Gauge = Val.companion<Gauge>().implTrait(Same).build();
      const meter = Val.of<Meter>({ n: 1 });
      const gauge = Val.of<Gauge>({ n: 1, unit: "kg" });
      expect([
        Meter.same(meter, gauge),
        Meter.same(meter, { n: 2 }),
        Gauge.dyn<Same>(gauge).same(meter),
      ]).toEqual([true, false, true]);
    });

    test("a later parameter takes a Val implementing the trait through Impl", () => {
      type Same = Trait<
        "Same",
        { n: number },
        { same: (self: Self, other: Impl<Same>) => boolean }
      >;
      const Same = Trait.companion<Same>()
        .impl(() => ({ same: (s, other) => s.n === other.n }))
        .build();
      type Meter = Val<"Meter", Record<never, never>, Same>;
      const Meter = Val.companion<Meter>().implTrait(Same).build();
      type Gauge = Val<"Gauge", { unit: string }, Same>;
      const Gauge = Val.companion<Gauge>().implTrait(Same).build();
      const meter = Val.of<Meter>({ n: 1 });
      const gauge = Val.of<Gauge>({ n: 1, unit: "kg" });
      expectTypeOf<Parameters<typeof Meter.same>>().toEqualTypeOf<
        [self: Meter, other: Impl<Same>]
      >();
      expect([
        Meter.same(meter, gauge),
        Meter.same(meter, Gauge.dyn<Same>(gauge).value),
        Gauge.dyn<Same>(gauge).same(meter),
      ]).toEqual([true, true, true]);

      type Plain = Val<"Plain", { n: number }>;
      // @ts-expect-error an object that merely holds the fields
      Meter.same(meter, { n: 1 });
      // @ts-expect-error a Val that does not declare the trait
      Meter.same(meter, Val.of<Plain>({ n: 1 }));
      // @ts-expect-error same through a box
      Gauge.dyn<Same>(gauge).same({ n: 1 });
      // @ts-expect-error a box is not the value it holds
      Meter.same(meter, Gauge.dyn<Same>(gauge));
    });

    test("Impl may appear anywhere in a member, and name another trait", () => {
      type Ping = Trait<
        "Ping",
        { n: number },
        { ping: (self: Self, all: readonly Impl<Ping>[], f: (p: Impl<Pong>) => void) => Impl<Ping> }
      >;
      type Pong = Trait<"Pong", { n: number }, { pong: (self: Self, p: Impl<Ping>) => Impl<Pong> }>;
      const Ping = Trait.companion<Ping>()
        .impl(() => ({ ping: (_p, all) => all[0]! }))
        .build();
      const Pong = Trait.companion<Pong>()
        .impl(() => ({ pong: (p) => p }))
        .build();
      type Ball = Val<"Ball", Record<never, never>, Ping & Pong>;
      const Ball = Val.companion<Ball>().implTrait(Ping).implTrait(Pong).build();
      const ball = Val.of<Ball>({ n: 1 });
      expect([Ball.ping(ball, [ball], () => {}), Ball.pong(ball, ball)]).toEqual([ball, ball]);
    });

    test("Self cannot hide inside a member's return type", () => {
      // @ts-expect-error a trait member cannot return Self
      type Union = Trait<"Union", { n: number }, { grow: (self: Self) => Self | null }>;
      // @ts-expect-error a union member cannot hide Self
      Trait.companion<Union>()
        .impl(() => ({}))
        .build();

      // @ts-expect-error a trait member cannot return Self
      type Closure = Trait<"Closure", { n: number }, { grow: (self: Self) => () => Self }>;
      // @ts-expect-error a returned function cannot hide Self
      Trait.companion<Closure>()
        .impl(() => ({}))
        .build();

      // @ts-expect-error a trait member cannot return Self
      type Sink = Trait<"Sink", { n: number }, { sink: (self: Self) => (other: Self) => void }>;
      // @ts-expect-error a returned function's parameter cannot hide Self
      Trait.companion<Sink>()
        .impl(() => ({}))
        .build();

      // @ts-expect-error a trait member cannot return Self
      type Tuple = Trait<"Tuple", { n: number }, { grow: (self: Self) => readonly [Self, number] }>;
      // @ts-expect-error a tuple cannot hide Self
      Trait.companion<Tuple>()
        .impl(() => ({}))
        .build();

      // @ts-expect-error a trait member cannot return Self
      type Wrapped = Trait<"Wrapped", { n: number }, { grow: (self: Self) => { next: Self } }>;
      // @ts-expect-error an object cannot hide Self
      Trait.companion<Wrapped>()
        .impl(() => ({}))
        .build();

      // @ts-expect-error a trait member cannot return Self
      type Later = Trait<"Later", { n: number }, { grow: (self: Self) => Promise<Self> }>;
      // @ts-expect-error a promise cannot hide Self
      Trait.companion<Later>()
        .impl(() => ({}))
        .build();

      type Safe = Trait<"Safe", { n: number }, { read: (self: Self) => (() => string) | null }>;
      const Safe = Trait.companion<Safe>()
        .impl(() => ({ read: (s) => () => String(s.n) }))
        .build();
      type Meter = Val<"Meter", Record<never, never>, Safe>;
      const Meter = Val.companion<Meter>().implTrait(Safe).build();
      expect(Meter.read(Val.of<Meter>({ n: 1 }))?.()).toBe("1");
    });

    test("the search for Self stops after four nested types", () => {
      type Four = Trait<
        "Four",
        { n: number },
        // @ts-expect-error a trait member cannot return Self
        { grow: (self: Self) => Promise<{ a: [{ b: Self }] }> }
      >;
      // @ts-expect-error Self inside four nested types is still caught
      Trait.companion<Four>()
        .impl(() => ({}))
        .build();

      type Five = Trait<
        "Five",
        { n: number },
        { grow: (self: Self) => Promise<{ a: [{ b: { c: Self } }] }> }
      >;
      // Self inside five nested types is missed
      Trait.companion<Five>()
        .impl(() => ({}))
        .build();
    });

    test("a member may return a type that refers to itself", async () => {
      type Chain = { readonly value: number; next: () => Chain };
      type Thunk = () => Thunk;
      type Async = Trait<
        "Async",
        { n: number },
        {
          load: (self: Self) => Promise<string>;
          chain: (self: Self) => Chain;
          thunk: Final<(self: Self) => Thunk>;
          // `thisArg` of `Map`'s `forEach` is an optional `any`, and `any` is not Self
          index: Final<(self: Self) => Map<string, number>>;
        }
      >;
      const Async = Trait.companion<Async>()
        .impl(() => ({
          load: async (s) => String(s.n),
          thunk: (_self) => {
            const thunk: Thunk = () => thunk;
            return thunk;
          },
          index: (s) => new Map([["n", s.n]]),
        }))
        .build();
      type Counter = Val<"Counter", Record<never, never>, Async>;
      const Counter = Val.companion<Counter>()
        .implTrait(Async, () => ({
          chain: (c) => {
            const from = (value: number): Chain => ({ value, next: () => from(value + 1) });
            return from(c.n);
          },
        }))
        .build();
      const counter = Val.of<Counter>({ n: 1 });
      expect(await Counter.load(counter)).toBe("1");
      expect(Counter.chain(counter).next().value).toBe(2);
    });
  });

  // The shape answers to the payload rules, so a trait no payload could ever satisfy is caught
  // where it is written rather than at the first Val that tries to implement it.
  describe("the shape", () => {
    test("must be a payload a Val could hold", () => {
      // @ts-expect-error functions are not allowed
      type BadFn = Trait<"BadFn", { run: () => void }>;
      expectTypeOf<BadFn>().not.toExtend<AnyTrait>();
      // @ts-expect-error functions are not allowed
      Trait.companion<BadFn>().build();

      // @ts-expect-error a key cannot be optional
      type BadOptional = Trait<"BadOptional", { nickname?: string }>;
      expectTypeOf<BadOptional>().not.toExtend<AnyTrait>();
      // @ts-expect-error a key cannot be optional
      Trait.companion<BadOptional>().build();

      // @ts-expect-error keys must be strings
      type BadKey = Trait<"BadKey", Readonly<Record<symbol, string>>>;
      expectTypeOf<BadKey>().not.toExtend<AnyTrait>();
      // @ts-expect-error keys must be strings
      Trait.companion<BadKey>().build();
    });

    test("cannot be a trait", () => {
      // @ts-expect-error a trait's shape cannot be a trait
      type Nested = Trait<"Nested", Greetable>;
      expectTypeOf<VerdictOf<Nested>>().toEqualTypeOf<{
        readonly Nested: Invalid<"a trait's shape cannot be a trait; write its fields">;
      }>();
    });

    // `any` and `never` satisfy every constraint, so the verdict alone reports them.
    test("cannot be `any` or `never`", () => {
      type Fault = Invalid<"a trait's shape cannot be `any` or `never`; write its fields">;
      // oxlint-disable-next-line no-explicit-any -- the case under test
      expectTypeOf<VerdictOf<Trait<"Loose", any>>>().toEqualTypeOf<{ readonly Loose: Fault }>();
      expectTypeOf<VerdictOf<Trait<"Empty", never>>>().toEqualTypeOf<{ readonly Empty: Fault }>();
      // The members' constraint reads the shape, so it reports it where the trait is declared.
      type Loose = Trait<
        "Loose",
        // oxlint-disable-next-line no-explicit-any -- the case under test
        any,
        // @ts-expect-error a trait's shape cannot be `any` or `never`
        { f: (self: Self) => number }
      >;
      expectTypeOf<Loose>().not.toBeNever();
    });

    test("is a record of fields or a primitive, not an array, a Val or a `Rec`", () => {
      type Held = Val<"ShapeHeld", { z: string }>;
      // @ts-expect-error a trait's shape must be a record of fields or a primitive
      type Listed = Trait<"Listed", string[]>;
      expectTypeOf<VerdictOf<Listed>>().toEqualTypeOf<{
        readonly Listed: Invalid<"a trait's shape must be a record of fields or a primitive">;
      }>();
      // `DeclarableShape` reports each at the declaration, separately from the verdict.
      expectTypeOf<DeclarableShape<string[]>>().toEqualTypeOf<
        Invalid<"a trait's shape must be a record of fields or a primitive">
      >();
      expectTypeOf<DeclarableShape<Held>>().toEqualTypeOf<
        Invalid<"a trait's shape cannot be a Val or an enum; write its fields">
      >();
      expectTypeOf<DeclarableShape<Rec<Held>>>().toEqualTypeOf<
        Invalid<"a trait's shape cannot be a `Rec`; write its fields">
      >();
      // @ts-expect-error a trait's shape cannot be a Val
      type Valued = Trait<"Valued", Held>;
      type Choice = Enum<"ShapeChoice", { A: { a: number }; B: { b: number } }>;
      // @ts-expect-error a trait's shape cannot be an enum
      type Chosen = Trait<"Chosen", Choice>;
      expectTypeOf<VerdictOf<Chosen>>().toEqualTypeOf<{
        readonly Chosen: Invalid<"a trait's shape cannot be a Val or an enum; write its fields">;
      }>();
      expectTypeOf<VerdictOf<Valued>>().toEqualTypeOf<{
        readonly Valued: Invalid<"a trait's shape cannot be a Val or an enum; write its fields">;
      }>();
      // @ts-expect-error a trait's shape cannot be a `Rec`
      type Recd = Trait<"Recd", Rec<Held>>;
      expectTypeOf<VerdictOf<Recd>>().toEqualTypeOf<{
        readonly Recd: Invalid<"a trait's shape cannot be a `Rec`; write its fields">;
      }>();
    });

    // A primitive intersected with `{}` extends `object`, but its shape is checked as a primitive's.
    test("can be a primitive intersected with `{}`, but not with an object that has fields", () => {
      type Prefixed = Trait<"Prefixed", `x${string}` & {}>;
      type Code = Val<"ShapeCode", `x${string}`, Prefixed>;
      expectTypeOf<Code>().toExtend<Impl<Prefixed>>();
      type Either = Trait<"Either", (`x${string}` & {}) | (string & {})>;
      Trait.companion<Either>();
      expectTypeOf<DeclarableShape<(`x${string}` & {}) | { a: string }>>().toEqualTypeOf<
        Invalid<"not a plain value">
      >();
      expectTypeOf<DeclarableShape<string & { x: never }>>().toEqualTypeOf<
        Invalid<"a primitive cannot be intersected with an object type; write the plain type">
      >();
    });

    test("leaves no field without a value", () => {
      // @ts-expect-error no value fits `x`
      type Clash = Trait<"Clash", { x: string & number }>;
      expectTypeOf<Clash>().not.toBeNever();
    });

    test("cannot be `unknown`", () => {
      // @ts-expect-error `unknown` is not a plain value
      type Unknown = Trait<"Unknown", unknown>;
      expectTypeOf<VerdictOf<Unknown>>().toEqualTypeOf<{
        readonly Unknown: Invalid<"`unknown` is not a plain value; write the type">;
      }>();
    });
  });

  // Read through `VerdictOf`, since `@ts-expect-error` at the gate passes on any error.
  describe("the declaration", () => {
    test("needs one string literal as its name", () => {
      type Fault = Invalid<"a trait's name must be one string literal">;
      // @ts-expect-error a trait's name must be one string literal
      type Either = Trait<"Left" | "Right", { n: number }, { f: (self: Self) => number }>;
      // @ts-expect-error a trait's name must be one string literal
      type Any = Trait<string, { n: number }>;
      // @ts-expect-error a trait's name must be one string literal
      type Prefixed = Trait<`x${string}`, { n: number }>;
      expectTypeOf<Either | Any | Prefixed>().not.toBeNever();
      // `any` and `never` satisfy every constraint, so the verdict alone reports them.
      // oxlint-disable-next-line no-explicit-any -- the case under test
      expectTypeOf<VerdictOf<Trait<any, { n: number }>>>().toEqualTypeOf<Fault>();
      expectTypeOf<VerdictOf<Trait<never, { n: number }>>>().toEqualTypeOf<Fault>();
    });

    test("takes a name an object's method has, and the empty string", () => {
      expectTypeOf<VerdictOf<Trait<"toString", { n: number }>>>().toEqualTypeOf<{
        readonly toString: Record<never, never>;
      }>();
      expectTypeOf<VerdictOf<Trait<"constructor", { n: number }>>>().toEqualTypeOf<{
        readonly constructor: Record<never, never>;
      }>();
      expectTypeOf<VerdictOf<Trait<"", { n: number }>>>().toEqualTypeOf<{
        readonly "": Record<never, never>;
      }>();
    });

    test("declares its members in one object type", () => {
      type Split = Trait<
        "Split",
        { n: number },
        // @ts-expect-error a trait's members must be one object type, not a union
        { f: (self: Self) => number } | { g: (self: Self) => string }
      >;
      expectTypeOf<VerdictOf<Split>>().toEqualTypeOf<
        Invalid<"a trait's members must be one object type, not a union">
      >();
      type Widened = Trait<
        "Widened",
        { n: number },
        // @ts-expect-error even where one object holds every key of the other
        { f: (self: Self) => number } | { f: (self: Self) => number; g: (self: Self) => string }
      >;
      type Optional = Trait<
        "Optional",
        { n: number },
        // @ts-expect-error even where each object is assignable to the other
        { f: (self: Self) => number } | { f: (self: Self) => number; g?: (self: Self) => string }
      >;
      expectTypeOf<Widened | Optional>().not.toBeNever();
    });
  });

  describe("build", () => {
    test("closes the chain: the companion has no step left", () => {
      for (const step of ["impl", "implAssoc", "build"] as const) {
        expectTypeOf(Greetable).not.toHaveProperty(step);
        expect(step in Greetable).toBe(false);
      }
    });

    test("a builder holds the steps alone", () => {
      const bare = Trait.companion<Greetable>();
      const builder = bare.impl(() => ({ shout: (g) => g.name.toUpperCase() }));
      expectTypeOf(builder).not.toHaveProperty("shout");
      for (const name of ["shout", "dyn", Shared])
        expect([name in bare, name in builder]).toEqual([false, false]);
    });

    test("a builder used as the companion is rejected by `implTrait`", () => {
      const builder = Trait.companion<Greetable>().impl(() => ({
        shout: (g) => g.name.toUpperCase(),
      }));
      expectTypeOf(builder).not.toHaveProperty("dyn");
      type Named = Val<"Named", Record<never, never>, Greetable>;
      Val.companion<Named>().implTrait(
        // @ts-expect-error pass the trait's companion, then the members it leaves open
        builder,
        () => ({ toWire: (n: Named) => n.name }),
      );
    });
  });

  describe("rejected names", () => {
    test("a member may take a field's name, since a box holds the value apart", () => {
      type Sized = Trait<"Sized", { size: number }, { size: (self: Self) => number }>;
      const Sized = Trait.companion<Sized>()
        .impl(() => ({ size: (s) => s.size * 2 }))
        .build();
      type Crate = Val<"SizedCrate", Record<never, never>, Sized>;
      const Crate = Val.companion<Crate>().implTrait(Sized).build();
      const boxed = Crate.dyn<Sized>(Crate.seal({ size: 3 }));
      expect([boxed.size(), boxed.value.size]).toEqual([6, 3]);
    });

    test("a member may not be named `value`, which a box reads its value through", () => {
      // @ts-expect-error a trait member cannot take `value`
      type Valued = Trait<"Valued", { n: number }, { value: (self: Self) => number }>;
      expectTypeOf<VerdictOf<Valued>>().toEqualTypeOf<{
        readonly Valued: {
          value: Invalid<"a trait member cannot take `value`, which a box reads its value through">;
        };
      }>();
    });

    test("but may take a step's name: no companion holds a step", () => {
      type Stepping = Trait<
        "Stepping",
        { name: string },
        { impl: (self: Self) => string; build: Final<(self: Self) => string> }
      >;
      const Stepping = Trait.companion<Stepping>()
        .impl(() => ({ build: (s) => s.name }))
        .build();
      type Step = Val<"Step", Record<never, never>, Stepping>;
      const Step = Val.companion<Step>()
        .implTrait(Stepping, () => ({ impl: (s) => s.name.toUpperCase() }))
        .build();
      const step = Step.seal({ name: "up" });
      expect([Step.impl(step), Step.build(step), Stepping.build(step)]).toEqual(["UP", "up", "up"]);
    });

    test("and any string the library once kept", () => {
      type Kept = Trait<
        "Kept",
        { name: string },
        { __valof_shared: Final<(self: Self) => string>; greet: (self: Self) => string }
      >;
      const Kept = Trait.companion<Kept>()
        .impl(() => ({ __valof_shared: (k) => k.name, greet: (k) => `Hi, ${k.name}` }))
        .build();
      type Keeper = Val<"Keeper", Record<never, never>, Kept>;
      const Keeper = Val.companion<Keeper>().implTrait(Kept).build();
      const keeper = Keeper.seal({ name: "kay" });
      expect([
        Kept.__valof_shared(keeper),
        Keeper.__valof_shared(keeper),
        Keeper.dyn<Kept>(keeper).greet(),
      ]).toEqual(["kay", "kay", "Hi, kay"]);
    });

    test("nor `dyn`, which a Val's companion boxes through", () => {
      // @ts-expect-error a trait member cannot take a name the library reserves
      type Boxed = Trait<"Boxed", { name: string }, { dyn: Final<(self: Self) => string> }>;
      // @ts-expect-error a trait member cannot take a name the library reserves
      Trait.companion<Boxed>()
        .impl(() => ({}))
        .build();
    });

    test("nor an index signature: each member has a name", () => {
      // @ts-expect-error a trait's members are named
      type Open = Trait<"Open", { name: string }, { [k: string]: (self: Self) => string }>;
      expectTypeOf<Open>().not.toBeNever();
    });

    test("but may take `then`", () => {
      type Awaited = Trait<"Awaited", { name: string }, { then: (self: Self) => string }>;
      Trait.companion<Awaited>()
        .impl(() => ({}))
        .build();
    });

    // The tests above name one wired member each. This one fails if `Wired` grows a name
    // `Declarable` still accepts. `"greet"` is the control: without it the conditional could
    // answer `never` for every name and the test would pass on nothing.
    test("no name in `Wired` is accepted", () => {
      type Named<K extends string> = Trait<
        "Named",
        { id: string },
        // @ts-expect-error members holding a type parameter do not fit; each instance is still checked
        Record<K, (self: Self) => string>
      >;
      type Accepted<K> = K extends string ? (Named<K> extends AnyTrait ? K : never) : never;
      expectTypeOf<Accepted<Wired>>().toEqualTypeOf<never>();
      expectTypeOf<Accepted<"greet">>().toEqualTypeOf<"greet">();
    });

    test("the wiring the two steps register is not a name at all", () => {
      type Held = Trait<
        "Held",
        { name: string },
        { defaults: (self: Self) => string; finals: Final<(self: Self) => string> }
      >;
      const Held = Trait.companion<Held>()
        .impl(() => ({
          defaults: (h) => h.name,
          finals: (h) => h.name.toUpperCase(),
        }))
        .build();
      type Note = Val<"Note", Record<never, never>, Held>;
      const Note = Val.companion<Note>().implTrait(Held).build();
      const n = Val.of<Note>({ name: "n" });
      expect([Note.defaults(n), Note.finals(n), Held.finals(n)]).toEqual(["n", "N", "N"]);
    });
  });

  describe("a Final member", () => {
    test("only a Final member is named on the trait", () => {
      expectTypeOf(Greetable).toHaveProperty("shout");
      expectTypeOf(Greetable).not.toHaveProperty("greet");
    });

    test("an implementation cannot take the companion's own names", () => {
      type Named = Val<"ExtraNamed", Record<never, never>, Greetable>;
      Val.companion<Named>().implTrait(Greetable, () => ({
        toWire: (n, sep) => n.name + sep,
        // @ts-expect-error a key the trait does not declare would replace the companion's `seal`
        seal: (n: Named) => n,
      }));
      Val.companion<Named>().implTrait(Greetable, () => ({
        toWire: (n, sep) => n.name + sep,
        // @ts-expect-error nor its `match`
        match: (n: Named) => n,
      }));
    });

    test("is called through the trait's companion", () => {
      expect(Greetable.shout(USER)).toBe("ALICE");
    });
  });

  describe("Impl", () => {
    test("is the type of any value implementing the trait", () => {
      const greeters: Impl<Greetable>[] = [USER, ADMIN];
      expect(greeters.map((g) => g.name)).toEqual(["alice", "root"]);
    });

    test("the trait itself only declares, and is no value's type", () => {
      // @ts-expect-error write `Impl<Greetable>`
      const greeter: Greetable = USER;
      expect(greeter).toBe(USER);
    });

    test("takes several traits as one intersection", () => {
      type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
      type Crate = Val<"Crate", Record<never, never>, Greetable & Weighed>;
      expectTypeOf<Crate>().toExtend<Impl<Greetable & Weighed>>();
      expectTypeOf<Impl<Greetable & Weighed>>().toExtend<Impl<Greetable> & Impl<Weighed>>();
      expectTypeOf<Impl<Greetable> & Impl<Weighed>>().toExtend<Impl<Greetable & Weighed>>();
      expectTypeOf<User>().not.toExtend<Impl<Greetable & Weighed>>();
    });

    test("takes no union: one is written as a union of Impl", () => {
      type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
      // @ts-expect-error write `Impl<A> | Impl<B>` for either trait
      const either: Impl<Greetable | Weighed> = USER;
      const written: Impl<Greetable> | Impl<Weighed> = USER;
      expect([either, written]).toEqual([USER, USER]);
    });
  });

  test("the brand stays out of `keyof` and of a spread", () => {
    expectTypeOf<keyof User>().toEqualTypeOf<"id" | "name">();
    expectTypeOf({ ...USER }).toEqualTypeOf<{ id: string; name: string }>();
  });
});

describe("dyn", () => {
  test("dispatches to the Val's own implementation", () => {
    const party: Dyn<Greetable>[] = [User.dyn<Greetable>(USER), Admin.dyn<Greetable>(ADMIN)];
    expect(party.map((p) => p.greet())).toEqual(["Hi, alice", "Sir root"]);
    expect(party.map((p) => p.toWire("/"))).toEqual(["a/alice", "admin/root"]);
    expect(party.map((p) => p.shout())).toEqual(["ALICE", "ROOT"]);
  });

  test("a value that merely holds the fields is not one of the trait's", () => {
    const loose = { name: "duck" };
    // @ts-expect-error a trait is a contract between Vals, and this is not one of them
    Greetable.shout(loose);
    // @ts-expect-error the same for the value a box holds
    User.dyn<Greetable>(loose);
    expectTypeOf(Greetable).not.toHaveProperty("dyn");
  });

  test("boxes only a trait the Val declares, named, and only its own value", () => {
    type Weighed = Trait<"Weighed", { name: string }, { heavy: (self: Self) => boolean }>;
    const Weighed = Trait.companion<Weighed>()
      .impl(() => ({ heavy: (w) => w.name.length > 3 }))
      .build();
    type Crate = Val<"Crate", Record<never, never>, Weighed>;
    const Crate = Val.companion<Crate>().implTrait(Weighed).build();
    const crate = Crate.seal({ name: "crate" });
    // @ts-expect-error `Crate` does not declare `Greetable`
    Crate.dyn<Greetable>(crate);
    // @ts-expect-error name the trait to box as
    Crate.dyn(crate);
    expectTypeOf<Parameters<typeof Crate.dyn<never>>[0]>().toEqualTypeOf<
      Invalid<"name the trait to box as: `.dyn<Trait>(value)`">
    >();
    // @ts-expect-error another Val's value
    Crate.dyn<Weighed>(USER);
    expect(Crate.dyn<Weighed>(crate).heavy()).toBe(true);
    // A companion with no trait has no `dyn`.
    type Plain = Val<"DynPlain", { n: number }>;
    const Plain = Val.companion<Plain>().build();
    expectTypeOf(Plain).not.toHaveProperty("dyn");
    expect("dyn" in Plain).toBe(false);
  });

  test("a box keeps the prototype's members its type shows", () => {
    const boxed = User.dyn<Greetable>(USER);
    expect(boxed.hasOwnProperty("value")).toBe(false);
  });

  test("a box's traits cannot disagree on a member's signature", () => {
    type Loud = Trait<"Loud", { name: string }, { greet: (self: Self) => number }>;
    // @ts-expect-error `greet` would need to return a string and a number
    type Clash = Dyn<Greetable & Loud>;
    expectTypeOf<Clash>().not.toBeNever();
  });

  test("passes as a function, with the trait named", () => {
    const boxes = [USER].map(User.dyn<Greetable>);
    expectTypeOf(boxes).toEqualTypeOf<Dyn<Greetable>[]>();
    expect(boxes.map((b) => b.greet())).toEqual(["Hi, alice"]);
  });

  test("a box holds the value under `value`, typed as the trait alone", () => {
    const boxed = User.dyn<Greetable>(USER);
    expect(boxed.value).toBe(USER);
    expectTypeOf(boxed.value).toEqualTypeOf<Impl<Greetable>>();
    expectTypeOf(boxed).not.toHaveProperty("name");
    expect(Reflect.get(boxed, "name")).toBeUndefined();
    // @ts-expect-error a box holds one value for good
    boxed.value = ADMIN;
  });

  test("each of a Val's traits boxes on its own", () => {
    type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
    const Weighed = Trait.companion<Weighed>()
      .impl(() => ({ heavy: (w) => w.kg > 10 }))
      .build();
    type Crate = Val<"Crate", Record<never, never>, Greetable & Weighed>;
    const Crate = Val.companion<Crate>()
      .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.name}${sep}${c.kg}` }))
      .implTrait(Weighed)
      .build();
    const c = Val.of<Crate>({ name: "box", kg: 20 });
    expect([Crate.dyn<Greetable>(c).greet(), Crate.dyn<Weighed>(c).heavy()]).toEqual([
      "Hi, box",
      true,
    ]);
  });

  test("takes several traits intersected, not a union", () => {
    type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
    const Weighed = Trait.companion<Weighed>()
      .impl(() => ({ heavy: (w) => w.kg > 10 }))
      .build();
    type Crate = Val<"BothCrate", Record<never, never>, Greetable & Weighed>;
    const Crate = Val.companion<Crate>()
      .implTrait(Greetable, () => ({ toWire: (c, sep) => `${c.name}${sep}${c.kg}` }))
      .implTrait(Weighed)
      .build();
    const both = Crate.dyn<Greetable & Weighed>(Crate.seal({ name: "c", kg: 20 }));
    expect([both.greet(), both.heavy(), both.value.kg]).toEqual(["Hi, c", true, 20]);
    const one: Dyn<Greetable> = both;
    expect(one.greet()).toBe("Hi, c");
    // @ts-expect-error a box takes traits intersected, not a union
    const either = null as unknown as Dyn<Greetable | Weighed>;
    // @ts-expect-error `User` declares `Greetable` alone
    User.dyn<Greetable & Weighed>(USER);
    expect(either).toBeNull();
  });

  test("takes a trait, not a Val", () => {
    type Plain = Val<"Plain", { n: number }>;
    // @ts-expect-error not a trait
    const box = null as unknown as Dyn<Plain>;
    // @ts-expect-error not a trait
    const value = null as unknown as Impl<Plain>;
    // @ts-expect-error not a trait
    Trait.companion<Plain>();
    expect([box, value]).toEqual([null, null]);
    // The key is the message, so `@ts-expect-error` alone would pass on any other.
    expectTypeOf<"not a trait">().toExtend<keyof OneTrait<Plain>>();
    expectTypeOf<"not a trait">().toExtend<keyof LoneTrait<Plain>>();
  });

  test("a trait's companion and `implTrait` take one trait, not a union", () => {
    type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
    expectTypeOf<"`Trait.companion` and `implTrait` take one trait; write one for each trait">().toExtend<
      keyof LoneTrait<Greetable | Weighed>
    >();
  });

  describe("the members", () => {
    test("cannot be `any` or `never`", () => {
      type Fault = Invalid<"a trait's members cannot be `any` or `never`; write them">;
      // oxlint-disable-next-line no-explicit-any -- the case under test
      expectTypeOf<VerdictOf<Trait<"Loose", { x: string }, any>>>().toEqualTypeOf<Fault>();
      expectTypeOf<VerdictOf<Trait<"Empty", { x: string }, never>>>().toEqualTypeOf<Fault>();
    });

    // `any` satisfies the members' constraint, so the verdict alone reports it.
    test("a member cannot be `any`", () => {
      type Fault = Invalid<"a trait member cannot be `any`; write its signature">;
      // oxlint-disable-next-line no-explicit-any -- the case under test
      type Loose = Trait<"Loose", { x: string }, { f: any }>;
      // oxlint-disable-next-line no-explicit-any -- the case under test
      type Sealed = Trait<"Sealed", { x: string }, { f: Final<any> }>;
      expectTypeOf<VerdictOf<Loose>>().toEqualTypeOf<{ readonly Loose: Fault }>();
      expectTypeOf<VerdictOf<Sealed>>().toEqualTypeOf<{ readonly Sealed: Fault }>();
    });

    // `implTrait` requires every member, so an optional one could never be implemented.
    // A box binds each member once, so it has no type argument to give a generic one.
    test("a member cannot be generic", () => {
      // @ts-expect-error a trait member cannot be generic
      type Echo = Trait<"Echo", { n: number }, { echo: <T>(self: Self, t: T) => T }>;
      // @ts-expect-error same, with the type parameter in the return type alone
      type Fill = Trait<"Fill", { n: number }, { fill: <T>(self: Self) => T[] }>;
      // A constrained parameter reads as its constraint, and a generic callback is an argument.
      type Narrow = Trait<
        "Narrow",
        { n: number },
        { len: <T extends string>(self: Self, t: T) => number }
      >;
      type Mapping = Trait<
        "Mapping",
        { n: number },
        { map: (self: Self, f: <U>(u: U) => U) => number }
      >;
      expectTypeOf<Echo | Fill>().not.toBeNever();
      expectTypeOf<Narrow | Mapping>().toExtend<AnyTrait>();
    });

    test("a member cannot be optional", () => {
      // @ts-expect-error a trait member cannot be optional; declare it required
      type Optional = Trait<"Optional", { x: string }, { f?: (self: Self) => string }>;
      expectTypeOf<Optional>().not.toExtend<AnyTrait>();
    });

    test("a member takes `Self` first", () => {
      // @ts-expect-error a trait member must take `Self` as its first parameter
      type Counted = Trait<"Counted", { x: string }, { f: (n: number) => string }>;
      // @ts-expect-error same, for a first parameter that does not take every Val
      type Named = Trait<"Named", { x: string }, { f: (self: string) => string }>;
      expectTypeOf<Counted | Named>().not.toExtend<AnyTrait>();
      type Wide = Trait<"Wide", { x: string }, { f: (self: Self | number) => string }>;
      expectTypeOf<Wide>().toExtend<AnyTrait>();
    });

    test("a member is named by a string", () => {
      const key: unique symbol = Symbol();
      // @ts-expect-error a trait member's name must be a string
      type Keyed = Trait<"Keyed", { x: string }, { [key]: (self: Self) => string }>;
      expectTypeOf<Keyed>().not.toBeNever();
    });
  });

  describe("a primitive payload", () => {
    type Marker = Trait<"Marker", Record<never, never>, { wire: (self: Self) => string }>;
    const Marker = Trait.companion<Marker>()
      .impl(() => ({ wire: (_m) => "marked" }))
      .build();
    type Email = Val<"Email", string, Marker>;
    const Email = Val.companion<Email>().implTrait(Marker).build();

    test("gets an empty target to stand behind", () => {
      const mail = Email.seal("a@example.com");
      expect([Email.wire(mail), Email.dyn<Marker>(mail).wire()]).toEqual(["marked", "marked"]);
    });

    test("a primitive shape needs a primitive payload", () => {
      type Wire = Trait<"Wire", string>;
      // @ts-expect-error the payload does not hold what the trait requires
      type Boxed = Val<"Boxed", { a: string }, Wire>;
      expectTypeOf<Boxed>().not.toBeNever();
      type Fault = Invalid<"the payload does not hold what the trait requires">;
      // Nor does a record hold a shape that is a primitive in part.
      type Open = Trait<"OpenWire", string & {}>;
      // @ts-expect-error the payload does not hold what the trait requires
      type Opened = Val<"Opened", { a: number }, Open>;
      expectTypeOf<ValVerdictOf<Opened>>().toEqualTypeOf<Fault>();
      type Named = Trait<"NamedShape", { z: string }>;
      // @ts-expect-error the payload does not hold what the trait requires
      type Both = Val<"Both", { z: string }, Named & Wire>;
      expectTypeOf<ValVerdictOf<Both>>().toEqualTypeOf<Fault>();
    });

    test("an enum's variant does not hold a primitive shape, whatever fields it has", () => {
      type Wire = Trait<"EnumWire", string>;
      // The variant's `length` is not read as a member of `string`.
      type Lengths = Enum<
        "Lengths",
        // @ts-expect-error the payload does not hold what the trait requires
        { A: { length: number }; B: { b: number } },
        Wire
      >;
      expectTypeOf<Lengths>().not.toExtend<AnyEnum>();
      type Fault = Invalid<"the payload does not hold what the trait requires">;
      type Variants = { A: { length: number }; B: { b: number } };
      expectTypeOf<DeclarableVariants<Variants, Wire>>().toExtend<Fault>();
    });
  });
});

describe("data-first and data-last", () => {
  const pipe = <A, B>(a: A, f: (a: A) => B): B => f(a);

  test("a trait's member takes the value first, or last, on the Val's companion", () => {
    expectTypeOf(User.toWire("/")).toEqualTypeOf<(self: User) => string>();
    expect([User.toWire(USER, "/"), User.toWire("/")(USER)]).toEqual(["a/alice", "a/alice"]);
  });

  test("one taking only the value has no form taking it last", () => {
    expectTypeOf(User.shout).toEqualTypeOf<(self: User) => string>();
    expect(pipe(USER, User.shout)).toBe("ALICE");
  });

  test("nor does a Final member on the trait's own companion", () => {
    expectTypeOf(Greetable.shout).toEqualTypeOf<(self: Impl<Greetable>) => string>();
    expect(pipe(ADMIN, Greetable.shout)).toBe("ROOT");
  });

  test("a member declared with arguments that can be left out is rejected", () => {
    // @ts-expect-error a member cannot have an optional or default parameter
    type Optional = Trait<"Optional", { n: number }, { at: (self: Self, i?: number) => number }>;
    // @ts-expect-error a parameter that can be left out
    Trait.companion<Optional>()
      .impl(() => ({}))
      .build();

    // @ts-expect-error a member cannot have a rest parameter, because the argument count tells data-last from data-first
    type Rest = Trait<"Rest", { n: number }, { sum: (self: Self, ...ns: number[]) => number }>;
    // @ts-expect-error a parameter that can be left out
    Trait.companion<Rest>()
      .impl(() => ({}))
      .build();
  });

  test("so is an implementation leaving out a parameter the declaration requires", () => {
    type Named = Val<"Named", { id: string }, Greetable>;
    expect(() =>
      Val.companion<Named>()
        .implTrait(Greetable, () => ({
          // @ts-expect-error a parameter that can be left out
          toWire: (n: Named, sep = "/") => n.id + sep,
        }))
        .build(),
    ).toThrow(/default or a rest parameter/);
    expect(() =>
      Val.companion<Named>()
        .implTrait(Greetable, () => ({
          // @ts-expect-error a parameter that can be left out
          toWire: (n: Named, ...seps: string[]) => n.id + seps.join(),
        }))
        .build(),
    ).toThrow(/default or a rest parameter/);
  });

  test("so is an implementation taking no parameter", () => {
    expect(() =>
      Trait.companion<Greetable>()
        .impl(() => ({
          // @ts-expect-error the first parameter must be the Val
          shout: () => "HI",
        }))
        .build(),
    ).toThrow(/first parameter/);
    type Named = Val<"Named", { id: string }, Greetable>;
    expect(() =>
      Val.companion<Named>()
        .implTrait(Greetable, () => ({
          // @ts-expect-error the first parameter must be the Val
          toWire: () => "named",
        }))
        .build(),
    ).toThrow(/first parameter/);
  });

  test("an implementation hiding a default or a rest parameter throws in development", () => {
    // oxlint-disable-next-line typescript/no-useless-default-assignment -- the annotation hides it on purpose
    const shout: (g: { name: string }) => string = (g = { name: "x" }) => g.name;
    expect(() =>
      Trait.companion<Greetable>()
        .impl(() => ({ shout }))
        .build(),
    ).toThrow(/default or a rest parameter/);
  });
});

describe("nesting", () => {
  test("a trait's shape may hold the Val that declares it", () => {
    type Branchy = Trait<"Branchy", { kids: Rec<Tree>[] }, { size: (self: Self) => number }>;
    const Branchy = Trait.companion<Branchy>().build();
    type Tree = Val<"BranchyTree", { n: number }, Branchy>;
    const Tree = Val.companion<Tree>()
      .implTrait(Branchy, () => ({ size: (t) => t.kids.length }))
      .build();
    const leaf = Tree.seal({ kids: [], n: 1 });
    expect(Tree.dyn<Branchy>(Tree.seal({ kids: [leaf], n: 2 })).size()).toBe(1);
  });

  type Team = Val<"Team", { id: string; lead: User }, Greetable>;
  const Team = Val.companion<Team>()
    .implTrait(Greetable, () => ({
      toWire: (t, sep) => `${t.id}${sep}${t.lead.name}`,
      greet: (t) => `Team ${t.name}`,
    }))
    .build();
  const team = Val.of<Team>({ id: "t", name: "core", lead: USER });

  test("a Val with a trait nests as a payload field", () => {
    expect([Team.greet(team), Team.toWire(team, "/"), User.greet(team.lead)]).toEqual([
      "Team core",
      "t/alice",
      "Hi, alice",
    ]);
  });

  test("the nested one boxes on its own", () => {
    expect(User.dyn<Greetable>(team.lead).greet()).toBe("Hi, alice");
    expect(Team.dyn<Greetable>(team).greet()).toBe("Team core");
  });

  test("a field cannot hold an Impl, alone, in a union or beside null, and points to an Enum", () => {
    type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
    type Message =
      Invalid<"a field cannot hold an `Impl`; declare an Enum of the types it may hold">;
    // @ts-expect-error a field cannot hold an Impl
    type Desk = Val<"Desk", { owner: Impl<Greetable> }>;
    expectTypeOf<ValVerdictOf<Desk>>().toEqualTypeOf<{ owner: Message }>();
    // @ts-expect-error a field cannot hold an Impl
    type Shelf = Val<"Shelf", { item: Impl<Greetable> | Impl<Weighed> }>;
    // @ts-expect-error a field cannot hold an Impl
    type Seat = Val<"Seat", { owner: Impl<Greetable> | null }>;
    // @ts-expect-error a field cannot hold an Impl
    type Row = Val<"Row", { owners: Impl<Greetable>[] }>;
    // @ts-expect-error a field cannot hold an Impl
    type Boxed = Val<"Boxed", { item: Dyn<Greetable> }>;
    type Plain = Val<"Plain", { n: number }>;
    // @ts-expect-error beside a Val, it gets the message about a Val
    type Stall = Val<"Stall", { owner: Impl<Greetable> | Plain }>;
    expectTypeOf<ValVerdictOf<Stall>>().toEqualTypeOf<{
      owner: Invalid<"only null and undefined can share a field with a Val; declare an Enum">;
    }>();
    // @ts-expect-error beside a Val implementing the trait, it gets the message about an Impl
    type Bench = Val<"Bench", { owner: Impl<Greetable> | User }>;
    expectTypeOf<ValVerdictOf<Bench>>().toEqualTypeOf<{ owner: Message }>();
    expectTypeOf<Shelf | Seat | Row | Boxed>().not.toBeNever();
  });

  test("nor can a payload be an Impl", () => {
    // @ts-expect-error a payload cannot be an Impl
    type Whole = Val<"Whole", Impl<Greetable>>;
    // @ts-expect-error a payload cannot be an Impl
    type Mixed = Val<"Mixed", { id: string } & Impl<Greetable>>;
    // @ts-expect-error a payload cannot be an Impl
    type Part = Payload<Impl<Greetable>>;
    // @ts-expect-error a payload cannot be a box either
    type Boxed = Val<"Boxed", Dyn<Greetable>>;
    expectTypeOf<Whole | Mixed | Part | Boxed>().not.toBeNever();
    type Message =
      Invalid<"a payload cannot be an `Impl`; write its fields, and declare the trait instead">;
    expectTypeOf<Allowed<Impl<Greetable>, "Val">>().toEqualTypeOf<Message>();
    // Nor one beside a Val implementing the trait.
    expectTypeOf<Allowed<Impl<Greetable> | User, "Val">>().toEqualTypeOf<Message>();
    // @ts-expect-error a payload cannot be an `Impl`
    type Shared = Enum<"Shared", { A: { n: number }; B: { m: number } }, Impl<Greetable>>;
    // @ts-expect-error a payload cannot be an Impl
    Enum.companion<Shared>().build();
    // @ts-expect-error a payload cannot be an `Impl`
    type Variant = Enum<"Variant", { A: { n: number } & Impl<Greetable>; B: { m: number } }>;
    // @ts-expect-error a payload cannot be an Impl
    Enum.companion<Variant>().build();
    // @ts-expect-error a trait's shape cannot be an `Impl`
    type Shaped = Trait<"Shaped", Impl<Greetable>>;
    expectTypeOf<VerdictOf<Shaped>>().toEqualTypeOf<{
      readonly Shaped: Invalid<"a trait's shape cannot be an `Impl`; write its fields">;
    }>();
  });

  test("a payload cannot declare a trait, and a Val points to its third type argument", () => {
    // @ts-expect-error a payload cannot declare a trait
    type Part = Payload<{ id: string; name: string } & Greetable>;
    expectTypeOf<Part>().toEqualTypeOf<Invalid<"a payload cannot declare a trait">>();
    // The constraint carries the message the type argument reports.
    expectTypeOf<Allowed<{ id: string; name: string } & Greetable, "Payload">>().toEqualTypeOf<
      Invalid<"a payload cannot declare a trait">
    >();
    // @ts-expect-error a payload cannot declare a trait
    type Card = Val<"Card", { id: string; name: string } & Greetable>;
    expectTypeOf<ValVerdictOf<Card>>().toEqualTypeOf<
      Invalid<"a payload cannot declare a trait; pass it as Val's third type argument">
    >();
  });

  test("traits whose shapes contradict each other are rejected, naming the contradiction", () => {
    type Ex = Trait<"Ex", { t: "x" }>;
    type Why = Trait<"Why", { t: "y" }>;
    type Str = Trait<"Str", string>;
    type Num = Trait<"Num", number>;
    type Fault = Invalid<"the traits' shapes contradict each other; no payload holds them all">;
    // @ts-expect-error the traits' shapes contradict each other
    type Fields = Val<"Fields", { a: string }, Ex & Why>;
    expectTypeOf<ValVerdictOf<Fields>>().toEqualTypeOf<Fault>();
    // @ts-expect-error the traits' shapes contradict each other
    type Prim = Val<"Prim", string, Str & Num>;
    expectTypeOf<ValVerdictOf<Prim>>().toEqualTypeOf<Fault>();
    // Literal shapes intersect the traits' declarations themselves to `never`.
    type LitX = Trait<"LitX", "x">;
    type LitY = Trait<"LitY", "y">;
    // @ts-expect-error the traits' shapes contradict each other
    type Lit = Val<"Lit", "x", LitX & LitY>;
    expectTypeOf<ValVerdictOf<Lit>>().toEqualTypeOf<Fault>();
    // Contradicting traits that a variant declares, not the enum.
    type Own = { A: { a: number } & Ex & Why; B: { b: number } };
    expectTypeOf<DeclarableVariants<Own, Record<never, never>>>().toExtend<Fault>();
    // @ts-expect-error the traits' shapes contradict each other
    type Variants = Enum<"Variants", { A: { a: number }; B: { b: number } }, Ex & Why>;
    expectTypeOf<DeclarableShared<Ex & Why>>().toEqualTypeOf<Fault>();
    expectTypeOf<Variants>().not.toExtend<AnyEnum>();
  });

  test("a field cannot be typed with the trait itself", () => {
    // @ts-expect-error a field cannot hold a trait
    type Desk = Val<"Desk", { owner: Greetable }>;
    // @ts-expect-error a field cannot hold a trait
    type Seat = Payload<{ owner: Greetable }>;
    expectTypeOf<Desk>().not.toBeNever();
    // Below the root, the root's message would suggest Val's third type argument for a field's trait,
    // and `Impl<Trait>` is rejected in a field too.
    expectTypeOf<Seat>().toEqualTypeOf<{
      owner: Invalid<"a field cannot hold a trait; declare an Enum of the types it may hold">;
    }>();
    // @ts-expect-error a field cannot hold a trait
    type Office = Enum<"Office", { Open: { owner: Greetable }; Shut: { at: number } }>;
    // @ts-expect-error a field cannot hold a trait
    Enum.companion<Office>().build();
  });
});

describe("building", () => {
  describe("companion", () => {
    // Every gate takes an `AnyTrait`, so one check covers the companion, a Val declaring the
    // trait and a box. None of them carries a check of its own.
    test("a broken declaration is caught at every gate", () => {
      // @ts-expect-error a trait member cannot take a name the library reserves
      type Wiring = Trait<"Wiring", { id: string }, { patch: (self: Self) => boolean }>;
      expectTypeOf<VerdictOf<Wiring>>().toEqualTypeOf<{
        readonly Wiring: {
          patch: Invalid<"a trait member cannot take a name the library reserves">;
        };
      }>();
      expectTypeOf<Wiring>().not.toExtend<AnyTrait>();
      // Naming `Wiring` is the error, so each directive is the assertion. The type resolves to
      // `any` from there, and an `expectTypeOf` on these lines would sit under the directive,
      // which swallows it whichever way the claim is written.
      // @ts-expect-error a trait member cannot take a name the library reserves
      Trait.companion<Wiring>().build();
      // @ts-expect-error same, at a Val that declares it
      const cell = null as unknown as Val<"Cell", { id: string }, Wiring>;
      // @ts-expect-error same, at a box
      const box = null as unknown as Dyn<Wiring>;
      expect([cell, box]).toHaveLength(2);
    });

    test("implements one trait", () => {
      type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;
      // @ts-expect-error a companion implements one trait
      Trait.companion<Greetable & Weighed>();
      // @ts-expect-error a companion implements one trait
      Trait.companion<Greetable | Weighed>();
    });

    // A left-out argument infers `never`.
    test("names its trait", () => {
      expectTypeOf(Trait.companion()).toEqualTypeOf<
        Invalid<"name the trait: `Trait.companion<Trait>()`">
      >();
    });

    test("a shape written with a rejected Payload is caught", () => {
      // @ts-expect-error functions are not allowed
      type Broken = Trait<"Broken", Payload<{ run: () => void }>>;
      expectTypeOf<Broken>().not.toExtend<AnyTrait>();
    });
  });

  describe("impl", () => {
    test("a default must implement one of the members", () => {
      type Stray = Trait<"Stray", { n: number }, { half: (self: Self) => number }>;
      Trait.companion<Stray>()
        // @ts-expect-error a trait's default must implement one of its members
        .impl(() => ({ double: (s: { n: number }) => s.n * 2 }))
        .build();
    });

    test("nor may a final name one that is not a member", () => {
      Trait.companion<Greetable>()
        .impl(() => ({
          // @ts-expect-error a trait's own implementation must be one of its members
          whisper: (g: { name: string }) => g.name,
        }))
        .build();
    });

    test("a member the trait implements cannot be optional, since `implTrait` counts it as there", () => {
      type Named = Trait<"OptionalNamed", { name: string }, { named: (self: Self) => string }>;
      const part: { named?: (n: Impl<Named>) => string } = {};
      // @ts-expect-error the trait may not implement `named`
      Trait.companion<Named>().impl(() => part);
    });

    test("is written any number of times, each member once", () => {
      const greets = Trait.companion<Greetable>().impl(() => ({ greet: (g) => `Hi, ${g.name}` }));
      const Both = greets.impl(() => ({ shout: (g) => g.name.toUpperCase() })).build();
      type Plain = Val<"TwiceImplemented", Record<never, never>, Greetable>;
      const Plain = Val.companion<Plain>()
        .implTrait(Both, () => ({ toWire: (p, sep) => `plain${sep}${p.name}` }))
        .build();
      const plain = Plain.seal({ name: "alice" });

      expect([Plain.greet(plain), Plain.shout(plain)]).toEqual(["Hi, alice", "ALICE"]);
      // @ts-expect-error this name is already taken
      greets.impl(() => ({ greet: (g: Impl<Greetable>) => g.name }));
    });

    test("a member calling a final names the companion and annotates its return", () => {
      const Loud = Trait.companion<Greetable>()
        .impl(() => ({
          shout: (g): string => g.name.toUpperCase(),
          greet: (g): string => `Hi, ${Loud.shout(g)}`,
        }))
        .build();

      type Plain = Val<"Plain", Record<never, never>, Greetable>;
      const Plain = Val.companion<Plain>()
        .implTrait(Loud, () => ({
          toWire: (p, sep) => `plain${sep}${p.name}`,
        }))
        .build();
      expect(Plain.greet(Val.of<Plain>({ name: "alice" }))).toBe("Hi, ALICE");
    });
  });

  describe("implAssoc", () => {
    test("collects members that do not take the trait, such as one over boxes", () => {
      const Greeting = Trait.companion<Greetable>()
        .implAssoc(() => ({
          greetAll: (boxes: readonly Dyn<Greetable>[]) => boxes.map((b) => b.greet()),
          joined: (sep: string, boxes: readonly Dyn<Greetable>[]) =>
            boxes.map((b) => b.value.name).join(sep),
          none: () => [],
        }))
        .build();
      const boxes = [User.dyn<Greetable>(USER), Admin.dyn<Greetable>(ADMIN)];
      expectTypeOf(Greeting.greetAll(boxes)).toEqualTypeOf<string[]>();
      expect([
        Greeting.greetAll(boxes),
        Greeting.joined("/", boxes),
        Greeting.joined(boxes)("/"),
        Greeting.none(),
      ]).toEqual([["Hi, alice", "Sir root"], "alice/root", "alice/root", []]);
    });

    test("its function receives nothing", () => {
      Trait.companion<Greetable>()
        // @ts-expect-error the function takes no parameter
        .implAssoc((supplied: { dyn: unknown }) => ({ boxed: () => supplied.dyn }))
        .build();
    });

    test("stays on the trait's companion, off every Val that implements it", () => {
      const Greeting = Trait.companion<Greetable>()
        .impl(() => ({ shout: (g) => g.name.toUpperCase() }))
        .implAssoc(() => ({ version: () => 1 }))
        .build();
      type Guest = Val<"AssocGuest", Record<never, never>, Greetable>;
      const Guest = Val.companion<Guest>()
        .implTrait(Greeting, () => ({
          greet: (g) => g.name,
          toWire: (g, sep) => `guest${sep}${g.name}`,
        }))
        .build();
      const guest = Guest.seal({ name: "g" });
      expectTypeOf(Guest).not.toHaveProperty("version");
      expect(["version" in Guest, Reflect.get(Guest.dyn<Greetable>(guest), "version")]).toEqual([
        false,
        undefined,
      ]);
      expect(Greeting.version()).toBe(1);
    });

    test("is written any number of times, before and after `impl`", () => {
      const Greeting = Trait.companion<Greetable>()
        // A step that returns no member takes no name.
        .implAssoc(() => ({}))
        .implAssoc(() => ({ prefix: () => "Hi" }))
        .impl(() => ({ shout: (g) => g.name.toUpperCase() }))
        // A member reaching the companion names it and annotates its return type, as in `impl`.
        .implAssoc(() => ({
          shoutAll: (gs: readonly Impl<Greetable>[]): string[] => gs.map((g) => Greeting.shout(g)),
        }))
        .build();
      expectTypeOf(Greeting.prefix).toEqualTypeOf<() => string>();
      expect([Greeting.prefix(), Greeting.shoutAll([USER])]).toEqual(["Hi", ["ALICE"]]);
    });

    test("a name is taken once, and the trait's members and the library's are reserved", () => {
      const assoc = Trait.companion<Greetable>().implAssoc(() => ({ total: () => 1 }));
      // @ts-expect-error this name is already taken
      assoc.implAssoc(() => ({ total: () => 2 }));
      // @ts-expect-error a member the trait declares, Final or not
      Trait.companion<Greetable>().implAssoc(() => ({ greet: () => 1 }));
      // @ts-expect-error a member the trait declares, Final or not
      Trait.companion<Greetable>().implAssoc(() => ({ shout: () => 1 }));
      // @ts-expect-error a name the library reserves, which a Val's companion boxes through
      Trait.companion<Greetable>().implAssoc(() => ({ dyn: () => 1 }));
      // @ts-expect-error a name the library reserves
      Trait.companion<Greetable>().implAssoc(() => ({ seal: () => 1 }));
    });

    test("a member whose arguments can be left out is rejected", () => {
      Trait.companion<Greetable>().implAssoc(() => ({
        // @ts-expect-error a parameter that can be left out
        names: (gs: readonly Impl<Greetable>[], sep?: string) => gs.map((g) => g.name).join(sep),
      }));
    });
  });
});
