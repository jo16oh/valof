import { describe, expect, expectTypeOf, test } from "vite-plus/test";

import type { AnyEnum, DeclarableShared, NameOf, SeedFor } from "./enum.ts";
import {
  equals,
  Val,
  type PayloadOf,
  type Private,
  type Rec,
  type Unpatchable,
  Enum,
  Trait,
  type Dyn,
  type Final,
  type Impl,
  type SealedPayload,
  type Self,
  Otherwise,
  Tag,
  type SeedOf,
  type VariantOf,
  type VariantsOf,
} from "./index.ts";
import type { CallBuildFirst, Invalid, Verdict } from "./val.ts";

// The verdict is a private field, so it is read through the class rather than by a key.
type VerdictOf<V> = V extends Verdict<infer X> ? X : never;

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
const Shape = Enum.companion<Shape>()
  .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
  .build();
const { Circle, Square } = Shape;

const CIRCLE = Circle.create({ r: 2 });
const SQUARE = Square.create({ side: 3 });

describe("the declaration", () => {
  test("derives one branded Val per variant", () => {
    expectTypeOf(CIRCLE).toEqualTypeOf<VariantOf<Shape, "Circle">>();
    expectTypeOf<VariantOf<Shape, "Circle"> | VariantOf<Shape, "Square">>().toEqualTypeOf<Shape>();
  });

  // An enum often starts with one variant and gains the rest later.
  test("one variant is an enum too", () => {
    type Lonely = Enum<"Lonely", { Only: { n: number } }>;
    const Lonely = Enum.companion<Lonely>()
      .Only.impl(() => ({ double: (o) => o.n * 2 }))
      .build();
    const only = Lonely.Only.create({ n: 2 });
    expectTypeOf(only).toEqualTypeOf<VariantOf<Lonely, "Only">>();
    expectTypeOf<VariantOf<Lonely, "Only">>().toEqualTypeOf<Lonely>();
    expect(Lonely.Only.double(only)).toBe(4);
    expect(Lonely.match(only, { Only: (o) => o.n })).toBe(2);
  });

  test("`create` takes the fields, and the value carries the tag it writes", () => {
    expectTypeOf<SeedFor<Shape, "Circle">>().toEqualTypeOf<{ readonly r: number }>();
    expectTypeOf(Circle.create).parameter(0).toEqualTypeOf<SeedFor<Shape, "Circle">>();
    expect(CIRCLE).toEqual({ r: 2, _tag: "Circle" });
  });

  test("`VariantsOf` lists the variants, and a variant's seed is `SeedOf<VariantOf<E, N>>`", () => {
    expectTypeOf<keyof VariantsOf<Shape>>().toEqualTypeOf<"Circle" | "Square">();
    expectTypeOf<SeedOf<VariantOf<Shape, "Circle">>>().toEqualTypeOf<{
      readonly r: number;
      readonly _tag: "Circle";
    }>();
    expectTypeOf(Circle.seal).parameter(0).toEqualTypeOf<SeedOf<VariantOf<Shape, "Circle">>>();
  });

  test("`VariantOf` with several names is the union of those variants", () => {
    type Trio = Enum<"Trio", { A: { n: number }; B: { s: string }; C: { b: boolean } }>;
    const Trio = Enum.companion<Trio>().build();
    type Pair = VariantOf<Trio, "A" | "B">;
    expectTypeOf<Pair>().toEqualTypeOf<VariantOf<Trio, "A"> | VariantOf<Trio, "B">>();
    const pair: Pair[] = [Trio.A.create({ n: 1 }), Trio.B.create({ s: "s" })];
    expectTypeOf<VariantOf<Trio, "C">>().not.toExtend<Pair>();

    const tagOf = <N extends "A" | "B">(value: VariantOf<Trio, N>): "A" | "B" => value._tag;
    expect(pair.map(tagOf)).toEqual(["A", "B"]);
    const widened = <N extends "A" | "B">(value: VariantOf<Trio, N>): Trio => value;
    expect(pair.map(widened)).toEqual(pair);
  });

  test("the brand is derived from the enum's name", () => {
    type Named = Val<"Shape.Circle", { r: number; _tag: "Circle" }>;
    expectTypeOf(CIRCLE).toExtend<Named>();
  });

  test("the payload is deep-copied, like any other Val, and `nocopy` adopts it on both gates", () => {
    type Crate = Enum<"Crate", { Full: { items: string[] }; Empty: { at: string } }>;
    const Crate = Enum.companion<Crate>()
      .Full.implCreate((items: string[]) => ({ items }))
      .build();
    const [created, checked, copied] = [["a"], ["a"], ["a"]];
    Crate.Full.create.nocopy(created);
    Crate.Full.seal.nocopy({ items: checked, _tag: "Full" });
    const full = Crate.Full.create(copied);
    copied.push("b");
    expect(full.items).toEqual(["a"]);
    expect([created, checked, copied].map(Object.isFrozen)).toEqual([true, true, false]);
  });

  test("`nocopy` on the default gates takes a mutable payload, as a Val's does", () => {
    type Shape = Enum<"Shape", { Circle: { r: number; tags: string[] } }>;
    const Shape = Enum.companion<Shape>().build();
    const sealed = { _tag: "Circle" as const, r: 2, tags: ["x"] };
    const created = { r: 3, tags: ["y"] };

    Shape.Circle.seal.nocopy(sealed);
    Shape.Circle.create.nocopy(created);
  });

  test("a variant with no fields takes an object, and nothing else", () => {
    type Signal = Enum<"Signal", { Stop: {}; Go: { speed: number } }>;
    const Signal = Enum.companion<Signal>().build();
    expectTypeOf(Signal.Stop.create({})).toExtend<SeedFor<Signal, "Stop">>();
    expectTypeOf<string>().not.toExtend<SeedFor<Signal, "Stop">>();
    expectTypeOf<Map<string, number>>().not.toExtend<SeedFor<Signal, "Stop">>();
    expectTypeOf<{ readonly _tag: "Stop" }>().toExtend<SealedPayload<Signal>>();
    // Through a cast, the seal throws rather than spread the string into its characters.
    expect(() => Signal.Stop.seal("text" as never)).toThrow(/variant's payload/);
    expect(() => Signal.Stop.seal([1] as never)).toThrow(/variant's payload/);
  });

  // The type is structural, and the spread that adds the tag would drop the prototype unseen.
  test("a class instance is rejected, like in any other Val", () => {
    class Ring {
      r = 1;
    }
    expect(() => Circle.create(new Ring())).toThrow(/instance of Ring/);
  });
});

describe("match", () => {
  test("narrows the handler's argument and is exhaustive", () => {
    const area = Shape.match(CIRCLE, {
      Circle: (c) => {
        expectTypeOf(c).toEqualTypeOf<VariantOf<Shape, "Circle">>();
        return Math.PI * c.r * c.r;
      },
      Square: (s) => s.side * s.side,
    });
    expectTypeOf(area).toEqualTypeOf<number>();
    expect(Shape.match(SQUARE, { Circle: (c) => c.r, Square: (s) => s.side })).toBe(3);
  });

  test("the return type is the handlers' union, not the first one", () => {
    const read = Shape.match(CIRCLE, { Circle: (c) => c.r, Square: (s) => `${s.side}` });
    expectTypeOf(read).toEqualTypeOf<string | number>();
  });

  test("a missing variant is a type error", () => {
    // @ts-expect-error Property 'Square' is missing
    Shape.match(CIRCLE, { Circle: (c) => c.r });
  });

  test("so is a key that names no variant", () => {
    Shape.match(CIRCLE, {
      Circle: (c) => c.r,
      Square: (s) => s.side,
      // @ts-expect-error this enum has no such variant
      Triangle: () => 0,
    });
    Shape.match(CIRCLE, {
      Circle: (c) => c.r,
      _: () => 0,
      // @ts-expect-error this enum has no such variant
      Triangle: () => 0,
    });
  });

  test("`_` takes the variants no other handler names, narrowed to them", () => {
    const read = (s: Shape) =>
      Shape.match(s, {
        Circle: (c) => c.r,
        _: (rest) => {
          expectTypeOf(rest).toEqualTypeOf<VariantOf<Shape, "Square">>();
          return `${rest.side}`;
        },
      });
    expectTypeOf(read).returns.toEqualTypeOf<number | string>();
    expect([read(CIRCLE), read(SQUARE)]).toEqual([2, "3"]);
  });

  test("`_` beside a handler for every variant is a type error", () => {
    Shape.match(CIRCLE, {
      Circle: (c) => c.r,
      Square: (s) => s.side,
      // @ts-expect-error every variant has a handler, so `_` never runs
      _: () => 0,
    });
  });

  test("`[Otherwise]` does what `_` does, and may not appear beside it or beside every handler", () => {
    const read = (s: Shape) =>
      Shape.match(s, {
        Circle: (c) => c.r,
        [Otherwise]: (rest) => {
          expectTypeOf(rest).toEqualTypeOf<VariantOf<Shape, "Square">>();
          return `${rest.side}`;
        },
      });
    expect([read(CIRCLE), read(SQUARE)]).toEqual([2, "3"]);
    Shape.match(CIRCLE, {
      Circle: (c) => c.r,
      Square: (s) => s.side,
      // @ts-expect-error every variant has a handler, so `[Otherwise]` never runs
      [Otherwise]: () => 0,
    });
    Shape.match(CIRCLE, {
      Circle: (c) => c.r,
      [Otherwise]: () => 0,
      // @ts-expect-error `[Otherwise]` handles the rest already
      _: () => 0,
    });
  });

  // `Symbol.for(…)` in a literal widens to `symbol`, which the type cannot distinguish from
  // `Otherwise`.
  test("a symbol other than `Otherwise` is rejected", () => {
    // @ts-expect-error this enum has no such variant
    Shape.match(CIRCLE, { Circle: (c) => c.r, [Symbol.for("valof.otherwise")]: () => 0 });
  });
});

describe("match on a tag alone", () => {
  const pick = (name: string): "Circle" | "Square" => (name === "round" ? "Circle" : "Square");

  test("runs the handler the tag selects, and returns the handlers' union", () => {
    const build = (name: string) =>
      Shape[Tag].match(pick(name), {
        Circle: () => Shape.Circle.create({ r: 2 }),
        Square: () => `square`,
      });
    expectTypeOf(build).returns.toEqualTypeOf<VariantOf<Shape, "Circle"> | string>();
    expect([build("round"), build("box")]).toEqual([CIRCLE, "square"]);
  });

  test("needs a handler for every tag the argument can hold, and no other", () => {
    // @ts-expect-error Property 'Square' is missing
    Shape[Tag].match(pick("round"), { Circle: () => 0 });
    Shape[Tag].match("Circle", {
      Circle: () => 0,
      // @ts-expect-error the tag never takes this value
      Square: () => 0,
    });
  });

  test("a tag the enum does not declare is rejected", () => {
    // @ts-expect-error not assignable to '"Circle" | "Square"'
    Shape[Tag].match("Triangle", { Triangle: () => 0 });
  });

  test("`_` runs for the tags no other handler names", () => {
    const build = (name: string) =>
      Shape[Tag].match(pick(name), { Circle: () => 0, _: () => "other" });
    expectTypeOf(build).returns.toEqualTypeOf<number | string>();
    expect([build("round"), build("box")]).toEqual([0, "other"]);
  });

  test("so does `[Otherwise]`", () => {
    const build = (name: string) =>
      Shape[Tag].match(pick(name), { Circle: () => 0, [Otherwise]: () => "other" });
    expect([build("round"), build("box")]).toEqual([0, "other"]);
  });

  test("`_` is a type error once every tag the argument can hold has a handler", () => {
    Shape[Tag].match("Circle", {
      Circle: () => 0,
      // @ts-expect-error every variant has a handler, so `_` never runs
      _: () => 0,
    });
  });
});

describe("`seal` seals a payload by its tag", () => {
  type Command = Enum<"Command", { New: { count: number }; Fail: { message: string } }>;
  const Command = Enum.companion<Command>().build();
  type Wire = SealedPayload<Command>;

  test("builds the variant the tag names, and returns the variants' union", () => {
    const parse = (wire: Wire) => Command.seal(wire);
    expectTypeOf(parse).returns.toEqualTypeOf<Command>();
    expect(parse({ _tag: "New", count: 2 })).toEqual(Command.New.create({ count: 2 }));
    expect(parse({ _tag: "Fail", message: "m" })).toEqual(Command.Fail.create({ message: "m" }));
  });

  test("`SealedPayload` of some variants holds only their payloads", () => {
    type Door = Enum<
      "Door",
      { Opened: { by: string }; Moved: { to: number }; Closed: {} },
      Tag<"kind"> & { id: string }
    >;
    type Opened = { readonly kind: "Opened"; readonly id: string; readonly by: string };
    type Closed = { readonly kind: "Closed"; readonly id: string };
    expectTypeOf<SealedPayload<VariantOf<Door, "Opened">>>().toEqualTypeOf<Opened>();
    expectTypeOf<SealedPayload<VariantOf<Door, "Opened" | "Closed">>>().toEqualTypeOf<
      Opened | Closed
    >();
    // `keyof` of a union of two declarations keeps only the names both have.
    type Stop = Enum<"Stop", { Halted: { at: number }; Closed: {} }>;
    expectTypeOf<
      SealedPayload<VariantOf<Door, "Opened"> | VariantOf<Stop, "Halted">>
    >().toEqualTypeOf<Opened | { readonly _tag: "Halted"; readonly at: number }>();
  });

  // TypeScript accepts a union tag wherever each of its values fits, so the payload below would
  // otherwise build a `New` that holds `message`.
  test("a payload holding another variant's field is rejected, as a literal or through a variable", () => {
    const tag: "New" | "Fail" = Math.random() > 0.5 ? "New" : "Fail";
    // @ts-expect-error Types of property '_tag' are incompatible
    Command.seal({ _tag: tag, count: 2, message: "m" });
    // No excess property check reaches an object that is not fresh, even with one tag.
    const held = { _tag: "New" as const, count: 2, message: "m" };
    // @ts-expect-error Types of property 'message' are incompatible
    Command.seal(held);
  });

  test("a field two variants share is not another variant's", () => {
    type Mark = Enum<"Mark", { Pin: { at: number }; Flag: { at: number }; Note: { text: string } }>;
    const Mark = Enum.companion<Mark>().build();
    expect(Mark.seal({ _tag: "Pin", at: 1 })).toEqual(Mark.Pin.create({ at: 1 }));
  });

  test("nor is a field that a variant's trait and the enum's trait both require", () => {
    type Keyed = Trait<"Keyed", { id: string }>;
    type Named = Trait<"Named", { id: string }>;
    type Card = Enum<"Card", { Debit: { pin: number } & Keyed; Gift: { note: string } }, Named>;
    const Card = Enum.companion<Card>().build();
    const gift = { _tag: "Gift" as const, id: "1", note: "x" };
    expect(Card.seal(gift)).toEqual(Card.Gift.create({ id: "1", note: "x" }));
    const held = { ...gift, pin: 1 };
    // @ts-expect-error Types of property 'pin' are incompatible
    Card.seal(held);
  });
});

describe("the tag", () => {
  test("narrows the union", () => {
    const read = (shape: Shape): number => {
      if (shape._tag === "Circle") {
        expectTypeOf(shape).toEqualTypeOf<VariantOf<Shape, "Circle">>();
        return shape.r;
      }
      expectTypeOf(shape).toEqualTypeOf<VariantOf<Shape, "Square">>();
      return shape.side;
    };
    expect([read(CIRCLE), read(SQUARE)]).toEqual([2, 3]);
  });

  test("a variant's seal takes the payload a value holds, tag included", () => {
    type Held = { readonly r: number; readonly _tag: "Circle" };
    expectTypeOf<Held>().toExtend<Parameters<typeof Circle.seal>[0]>();
    expectTypeOf<Parameters<typeof Circle.seal>[0]>().toExtend<Held>();
    expect(Circle.seal(Val.unwrap(CIRCLE))).toEqual(CIRCLE);
    expect(Circle.seal(JSON.parse(JSON.stringify(CIRCLE)))).toEqual(CIRCLE);
    // @ts-expect-error the tag is part of the payload
    Circle.seal({ r: 1 });
    // @ts-expect-error and it names this variant
    Circle.seal({ r: 1, _tag: "Square" });
  });

  // A seal checks the payload it receives, and rewriting the tag would hide the one that came in.
  test("a seal sees the tag the payload carries, and nothing rewrites it", () => {
    const seen: unknown[] = [];
    const Checked = Enum.companion<Shape>()
      .Circle.implSeal((c, seal) => {
        const tag: string = c._tag;
        seen.push(tag);
        return tag === "Circle" ? seal(c) : new TypeError("not a Circle");
      })
      .build();
    expect(Checked.Circle.seal(JSON.parse('{ "_tag": "Square", "r": 1 }'))).toBeInstanceOf(
      TypeError,
    );
    expect(seen).toEqual(["Square"]);
  });

  // Like a Val's default seal given `any`: the payload is used as it came.
  test("the default seal keeps a tag that a cast or `any` let in", () => {
    const misTagged = Circle.seal(JSON.parse('{ "_tag": "Square", "r": 1 }'));
    expect(misTagged).toEqual({ _tag: "Square", r: 1 });
  });

  test("and `patch` cannot reach it", () => {
    Circle.patch(CIRCLE, (d) => {
      // @ts-expect-error a patch cannot switch variants
      d._tag = "Square";
      // @ts-expect-error nor write another variant's field
      d.side = 1;
    });
    // @ts-expect-error nor through a parameter typed to hold the tag
    Circle.patch(CIRCLE, (d: { r: number; _tag?: string }) => {
      d._tag = "Square";
    });
  });

  describe("a name of your own", () => {
    type Event = Enum<"Event", { Click: { x: number }; Key: { code: string } }, Tag<"kind">>;
    const Event = Enum.companion<Event>().tag("kind").build();

    test("`.tag()` writes it, and `[Tag].key` returns it, typed as the literal", () => {
      expect(Event.Click.create({ x: 1 })).toEqual({ x: 1, kind: "Click" });
      expectTypeOf(Event[Tag].key).toEqualTypeOf<"kind">();
      expect(Event[Tag].key).toBe("kind");
      expect(Shape[Tag].key).toBe("_tag");
    });

    test("a variant's steps follow `.tag()`", () => {
      const Clicked = Enum.companion<Event>()
        .tag("kind")
        .Click.implSeal((c, seal) => (c.x >= 0 ? seal(c) : new RangeError("x")))
        .build();
      expect(Clicked.Click.create({ x: 1 })).toEqual({ x: 1, kind: "Click" });
      expect(Clicked.seal({ kind: "Click", x: -1 })).toBeInstanceOf(RangeError);
    });

    // Forgotten, misspelled, or called where the default holds: the type answers for all three,
    // which is why there is no `tag-mismatch` lint rule.
    test("the step follows the declaration", () => {
      // @ts-expect-error Property 'build' does not exist: the name comes first
      Enum.companion<Event>().build();
      // @ts-expect-error '"type"' is not assignable to '"kind"'
      Enum.companion<Event>().tag("type").build();
      // @ts-expect-error Property 'tag' does not exist: the default needs no step
      Enum.companion<Shape>().tag("_tag").build();
    });
  });
});

describe("shared fields", () => {
  type Node = Enum<"Node", { Leaf: { value: number }; Branch: { size: number } }, { id: string }>;
  const Node = Enum.companion<Node>().build();

  test("every variant's seal requires them, and the union reads them", () => {
    const leaf = Node.Leaf.create({ id: "l1", value: 1 });
    expect(leaf).toEqual({ id: "l1", value: 1, _tag: "Leaf" });
    const node: Node = leaf;
    expectTypeOf(node.id).toEqualTypeOf<string>();
  });

  test("a shared field may hold a Val, and takes nothing else", () => {
    type Owner = Val<"Owner", { id: string }>;
    const Owner = Val.companion<Owner>().build();
    type Doc = Enum<"Doc", { Draft: { n: number }; Final: { s: string } }, { owner: Owner }>;
    const Doc = Enum.companion<Doc>().build();
    Doc.Draft.create({ n: 1, owner: Owner.seal({ id: "o" }) });
    // @ts-expect-error a record is not an Owner
    Doc.Draft.create({ n: 1, owner: { id: "o" } });
  });
});

describe("members", () => {
  type Money = Enum<"Money", { Cash: { yen: number }; Card: { limit: number } }, { id: string }>;
  const Money = Enum.companion<Money>()
    .Cash.impl(() => ({ doubled: (c) => c.yen * 2 }))
    .impl(() => ({
      spendable: (m): number =>
        Money.match(m, { Cash: (c) => Money.Cash.doubled(c), Card: (c) => c.limit }),
    }))
    .build();

  test("a member has no `this`, on the union or on a variant", () => {
    Enum.companion<Shape>()
      .Circle.impl(() => ({
        d(c) {
          expectTypeOf(this).toEqualTypeOf<undefined>();
          return c.r * 2;
        },
      }))
      .impl(() => ({
        tag(s) {
          expectTypeOf(this).toEqualTypeOf<undefined>();
          return s._tag;
        },
      }))
      .build();
  });

  test("an implementation has no `this`, on the union or on a variant", () => {
    type Named = Trait<"Named", { id: string }, { label: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Coded = Trait<"Coded", { n: number }, { code: (self: Self) => number }>;
    const Coded = Trait.companion<Coded>().build();
    type Card = Enum<"Card", { A: Coded; B: { s: string } }, Named>;
    Enum.companion<Card>()
      .A.implTrait(Coded, () => ({
        code(a) {
          expectTypeOf(this).toEqualTypeOf<undefined>();
          return a.n;
        },
      }))
      .implTrait(Named, () => ({
        label(c) {
          expectTypeOf(this).toEqualTypeOf<undefined>();
          return c.id;
        },
      }))
      .build();
  });

  test("a step's function receives the union's `seal`, and a variant's `seal` and `patch`", () => {
    type Named = Trait<"Named", { id: string }, { label: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Coded = Trait<"Coded", { n: number }, { code: (self: Self) => number }>;
    const Coded = Trait.companion<Coded>().build();
    type Card = Enum<"Card", { A: Coded; B: { s: string } }, Named>;
    const Card = Enum.companion<Card>()
      .A.impl(({ patch }) => ({
        next: (a) =>
          patch(a, (d) => {
            d.n = a.n + 1;
          }),
      }))
      .A.implTrait(Coded, ({ seal }) => ({
        code: (a) => seal({ _tag: "A", id: a.id, n: a.n * 2 }).n,
      }))
      .impl((supplied) => {
        expectTypeOf(supplied).not.toHaveProperty("patch");
        return { again: (c) => supplied.seal(c) };
      })
      .implTrait(Named, ({ seal }) => ({ label: (c) => seal(c).id }))
      .build();
    const a = Card.A.create({ id: "a", n: 1 });
    expect([Card.A.next(a).n, Card.A.code(a), Card.again(a), Card.label(a)]).toEqual([
      2,
      2,
      a,
      "a",
    ]);
  });

  test("a step's function receives `create`, and the gates `Private` hides", () => {
    type Card = Enum<"Card", { A: { n: number }; B: { s: string } }, { id: string }>;
    const Card = Enum.companion<Card>()
      .option<Private<"seal" | "create">>()
      .A.impl(({ seal, create }) => ({
        copy: (a) => create({ id: a.id, n: a.n }),
        next: (a) => seal({ _tag: "A", id: a.id, n: a.n + 1 }),
      }))
      .implCreate((id: string) => ({ _tag: "A", id, n: 0 }))
      .impl(({ seal, create }) => ({ fresh: (c) => create(c.id), again: (c) => seal(c) }))
      .build();
    const a = Enum.companion<Card>().build().A.create({ id: "a", n: 1 });
    expectTypeOf(Card).not.toHaveProperty("seal");
    expectTypeOf(Card).not.toHaveProperty("create");
    expectTypeOf(Card.A).not.toHaveProperty("seal");
    expectTypeOf(Card.A).not.toHaveProperty("create");
    expect([Card.A.copy(a), Card.A.next(a), Card.fresh(a), Card.again(a)]).toEqual([
      a,
      { _tag: "A", id: "a", n: 2 },
      { _tag: "A", id: "a", n: 0 },
      a,
    ]);
  });

  test("a variant's member takes that variant, with no annotation", () => {
    expectTypeOf<Parameters<typeof Money.Cash.doubled>>().toEqualTypeOf<
      [self: VariantOf<Money, "Cash">]
    >();
    expect(Money.spendable(Money.Cash.create({ id: "c", yen: 100 }))).toBe(200);
    expect(Money.spendable(Money.Card.create({ id: "d", limit: 5 }))).toBe(5);
  });

  test("a frame is built once, not on every read", () => {
    expect(Money.Cash).toBe(Money.Cash);
  });

  test("a member reaching nothing off the companion needs no annotation", () => {
    const Plain = Enum.companion<Shape>()
      .impl(() => ({ sides: (s) => (s._tag === "Circle" ? 0 : 4) }))
      .build();
    expectTypeOf<Parameters<typeof Plain.sides>>().toEqualTypeOf<[self: Shape]>();
    expectTypeOf<ReturnType<typeof Plain.sides>>().toEqualTypeOf<0 | 4>();
    expect(Plain.sides(Plain.Circle.create({ r: 1 }))).toBe(0);
  });

  test("a union member may not take a variant's name", () => {
    Enum.companion<Shape>()
      // @ts-expect-error a member cannot cover a variant
      .impl(() => ({ Circle: (s: Shape) => s }))
      .build();
  });

  test("nor `match`, nor a name the library reserves", () => {
    Enum.companion<Shape>()
      // @ts-expect-error `match` is the library's
      .impl(() => ({ match: (s: Shape) => s }))
      .build();
    Enum.companion<Shape>()
      // @ts-expect-error `patch` is the library's
      .impl(() => ({ patch: (s: Shape) => s }))
      .build();
  });

  test("a variant's member may not take a name the library reserves", () => {
    Enum.companion<Shape>()
      // @ts-expect-error `seal` is the library's
      .Circle.impl(() => ({ seal: (c: VariantOf<Shape, "Circle">) => c }))
      .build();
  });

  test("a step does not mutate the one before it", () => {
    const before = Enum.companion<Shape>();
    const after = before.Circle.impl(() => ({ diameter: (c) => c.r * 2 })).build();
    expect(Object.hasOwn(after.Circle, "diameter")).toBe(true);
    expect(Object.hasOwn(before.build().Circle, "diameter")).toBe(false);
  });
});

describe("implAssoc", () => {
  describe("on the union", () => {
    test("the function receives the enum's `seal` and `create`", () => {
      const Parsed = Enum.companion<Shape>()
        .implSeal((s, seal) => (s._tag === "Circle" && s.r < 0 ? undefined : seal(s)))
        .implCreate((side: number) => ({ _tag: "Square" as const, side }))
        .implAssoc(({ seal, create }) => ({
          fromRadius: (r: number) => seal({ _tag: "Circle", r }),
          fromSide: (side: number) => create(side),
        }))
        .build();
      expectTypeOf(Parsed.fromRadius(1)).toEqualTypeOf<Shape | undefined>();
      expect([Parsed.fromRadius(-1), Parsed.fromSide(2)]).toEqual([
        undefined,
        { _tag: "Square", side: 2 },
      ]);
    });

    test("a member reaching a variant names the companion and annotates its return", () => {
      const Parsed = Enum.companion<Shape>()
        .implAssoc(() => ({
          parse: (raw: string): Shape =>
            raw.startsWith("c")
              ? Parsed.Circle.create({ r: Number(raw.slice(1)) })
              : Parsed.Square.create({ side: Number(raw.slice(1)) }),
        }))
        .build();
      expect([Parsed.parse("c1"), Parsed.parse("s2")]).toEqual([
        { _tag: "Circle", r: 1 },
        { _tag: "Square", side: 2 },
      ]);
    });

    test("a member takes its first argument first, or last, and one taking none as it is", () => {
      const Scaled = Enum.companion<Shape>()
        .implAssoc(({ seal }) => ({
          circle: (r: number, by: number) => seal({ _tag: "Circle", r: r * by }),
          unit: () => seal({ _tag: "Square", side: 1 }),
        }))
        .build();
      expect([Scaled.circle(1, 2), Scaled.circle(2)(1), Scaled.unit()]).toEqual([
        { _tag: "Circle", r: 2 },
        { _tag: "Circle", r: 2 },
        { _tag: "Square", side: 1 },
      ]);
    });

    test("is written any number of times, before and after `impl` and `implTrait`", () => {
      type Named = Trait<"AssocNamed", { id: string }, { named: (self: Self) => string }>;
      const Named = Trait.companion<Named>().build();
      type Coin = Enum<"AssocCoin", { Heads: { n: number }; Tails: { n: number } }, Named>;
      const Coin = Enum.companion<Coin>()
        .implAssoc(({ seal }) => ({ heads: (id: string) => seal({ _tag: "Heads", id, n: 1 }) }))
        .implTrait(Named, () => ({ named: (c) => c.id }))
        .impl(() => ({ value: (c) => c.n }))
        .implAssoc(() => ({ label: (id: string): string => Coin.named(Coin.heads(id)) }))
        .build();
      expectTypeOf(Coin.heads("a")).toEqualTypeOf<Coin>();
      expect([Coin.label("a"), Coin.value(Coin.heads("a"))]).toEqual(["a", 1]);
    });

    test("closes the variants' steps and the gates", () => {
      const assoc = Enum.companion<Shape>().implAssoc(() => ({ sides: () => 4 }));
      const plugged = Enum.companion<Shape>().use((b) => b.impl(() => ({ tag: (s) => s._tag })));
      for (const step of ["Circle", "implSeal", "implCreate"] as const) {
        expectTypeOf(assoc).not.toHaveProperty(step);
        expectTypeOf(plugged).not.toHaveProperty(step);
      }
    });

    test("a name is taken once, and a variant's, `match` and the library's are reserved", () => {
      type Named = Trait<"AssocTakenNamed", { id: string }, { named: (self: Self) => string }>;
      const Named = Trait.companion<Named>().build();
      type Coin = Enum<"AssocTakenCoin", { Heads: { n: number }; Tails: { n: number } }, Named>;
      const named = Enum.companion<Coin>().implTrait(Named, () => ({ named: (c) => c.id }));
      // @ts-expect-error this name is already taken
      named.implAssoc(() => ({ named: (id: string) => id }));
      const assoc = Enum.companion<Coin>().implAssoc(() => ({ value: (n: number) => n }));
      // @ts-expect-error this name is already taken
      assoc.implAssoc(() => ({ value: (n: number) => n }));
      // @ts-expect-error this name is already taken
      assoc.impl(() => ({ value: (c: Coin) => c.n }));
      Enum.companion<Coin>()
        .impl(() => ({ value: (c) => c.n }))
        // @ts-expect-error this name is already taken
        .impl(() => ({ value: (c: Coin) => c.n }));
      Enum.companion<Coin>()
        .impl(() => ({ value: (c) => c.n }))
        // @ts-expect-error this name is already taken
        .implAssoc(() => ({ value: () => 1 }));
      // @ts-expect-error a trait the enum declares answers to this name
      Enum.companion<Coin>().implAssoc(() => ({ named: () => 1 }));
      // @ts-expect-error a member cannot cover a variant
      Enum.companion<Coin>().implAssoc(() => ({ Heads: () => 1 }));
      // @ts-expect-error `match` is the library's
      Enum.companion<Coin>().implAssoc(() => ({ match: () => 1 }));
      // @ts-expect-error `seal` is the library's
      Enum.companion<Coin>().implAssoc(() => ({ seal: () => 1 }));
    });

    test("a member whose arguments can be left out is rejected", () => {
      Enum.companion<Shape>().implAssoc(({ seal }) => ({
        // @ts-expect-error a parameter that can be left out
        circle: (r: number, by?: number) => seal({ _tag: "Circle", r: r * (by ?? 1) }),
      }));
    });
  });

  describe("on a variant", () => {
    test("the function receives the variant's `seal`, `create` and `patch`", () => {
      const Sized = Enum.companion<Shape>()
        .Circle.implSeal((c, seal) => (c.r < 0 ? undefined : seal(c)))
        .Circle.implAssoc(({ seal, create, patch }) => ({
          unit: () => create({ r: 1 }),
          fromRadius: (r: number) => seal({ _tag: "Circle", r }),
          grown: (r: number, c: VariantOf<Shape, "Circle">) =>
            patch(c, (d) => {
              d.r = c.r + r;
            }),
        }))
        .build();
      const unit = Sized.Circle.unit();
      expectTypeOf(unit).toEqualTypeOf<VariantOf<Shape, "Circle"> | undefined>();
      expect([unit, Sized.Circle.fromRadius(-1), Sized.Circle.grown(CIRCLE)(1)]).toEqual([
        { _tag: "Circle", r: 1 },
        undefined,
        { _tag: "Circle", r: 3 },
      ]);
    });

    test("is written any number of times, and closes the variant's gates", () => {
      const twice = Enum.companion<Shape>()
        .Circle.implAssoc(() => ({ pi: () => 3.14 }))
        .Circle.implAssoc(() => ({ tau: () => 6.28 }));
      expectTypeOf(twice.Circle).not.toHaveProperty("implSeal");
      expectTypeOf(twice.Circle).not.toHaveProperty("implCreate");
      const Round = twice.build();
      expect([Round.Circle.pi(), Round.Circle.tau()]).toEqual([3.14, 6.28]);
    });

    test("a name is taken once, and the library's are reserved", () => {
      const assoc = Enum.companion<Shape>().Circle.implAssoc(() => ({ unit: () => 1 }));
      // @ts-expect-error this name is already taken
      assoc.Circle.implAssoc(() => ({ unit: () => 2 }));
      // @ts-expect-error this name is already taken
      assoc.Circle.impl(() => ({ unit: (c: VariantOf<Shape, "Circle">) => c.r }));
      Enum.companion<Shape>()
        .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
        // @ts-expect-error this name is already taken
        .Circle.implAssoc(() => ({ diameter: () => 1 }));
      Enum.companion<Shape>()
        .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
        // @ts-expect-error this name is already taken
        .Circle.impl(() => ({ diameter: (c: VariantOf<Shape, "Circle">) => c.r }));
      // @ts-expect-error `seal` is the library's
      Enum.companion<Shape>().Circle.implAssoc(() => ({ seal: () => 1 }));
    });

    test("a trait's member names are held against it, the enum's and the variant's own", () => {
      type Named = Trait<"AssocVariantNamed", { id: string }, { named: (self: Self) => string }>;
      const Named = Trait.companion<Named>().build();
      type Coin = Enum<"AssocVariantCoin", { Heads: { n: number }; Tails: { n: number } }, Named>;
      // @ts-expect-error a trait the enum declares answers to this name
      Enum.companion<Coin>().Heads.implAssoc(() => ({ named: () => 1 }));
      type Labelled = Trait<
        "AssocLabelled",
        { label: string },
        { labelled: (self: Self) => string }
      >;
      const Labelled = Trait.companion<Labelled>().build();
      type Item = Enum<
        "AssocVariantItem",
        { Book: { pages: number } & Labelled; Pen: { ink: string } }
      >;
      Enum.companion<Item>()
        // @ts-expect-error this name is already taken
        .Book.implAssoc(() => ({ labelled: () => 1 }))
        .Book.implTrait(
          // @ts-expect-error another member already answers to one of these names
          Labelled,
          () => ({ labelled: (b: VariantOf<Item, "Book">) => b.label }),
        );
    });

    test("a member whose arguments can be left out is rejected", () => {
      Enum.companion<Shape>().Circle.implAssoc(({ create }) => ({
        // @ts-expect-error a parameter that can be left out
        sized: (r: number, by?: number) => create({ r: r * (by ?? 1) }),
      }));
    });

    test("is the variant's alone", () => {
      const Round = Enum.companion<Shape>()
        .Circle.implAssoc(() => ({ pi: () => 3.14 }))
        .build();
      expectTypeOf(Round).not.toHaveProperty("pi");
      expectTypeOf(Round.Square).not.toHaveProperty("pi");
      expect([Object.hasOwn(Round, "pi"), Object.hasOwn(Round.Square, "pi")]).toEqual([
        false,
        false,
      ]);
    });
  });
});

describe("patch", () => {
  describe("a nested variant", () => {
    type Holder = Val<"Holder", { id: string; shape: Shape }>;
    const Holder = Val.companion<Holder>().build();
    const holder = Holder.seal({ id: "h", shape: CIRCLE });

    test("is no draft: assign a variant its own constructor built", () => {
      expect(() =>
        Holder.patch(holder, (d) => {
          if (d.shape._tag !== "Circle") return;
          // @ts-expect-error a variant is read-only in the draft, and development freezes it
          d.shape.r = 3;
        }),
      ).toThrow(TypeError);
      expect(
        Holder.patch(holder, (d) => {
          d.shape = SQUARE;
        }).shape,
      ).toEqual({
        side: 3,
        _tag: "Square",
      });
    });

    test("unwraps to the payload of each variant", () => {
      expectTypeOf(Val.unwrap(holder).shape).toEqualTypeOf<
        { r: number; _tag: "Circle" } | { side: number; _tag: "Square" }
      >();
    });
  });
});

describe("recursion", () => {
  type Tree = Enum<"Tree", { Leaf: { value: number }; Branch: { kids: Rec<Tree>[] } }>;
  const Tree = Enum.companion<Tree>()
    .impl(() => ({
      total: (t: Tree): number =>
        Tree.match(t, {
          Leaf: (l) => l.value,
          Branch: (b) => b.kids.reduce((n, kid) => n + Tree.total(kid), 0),
        }),
    }))
    .build();

  test("a variant holds the union it belongs to", () => {
    const leaf = Tree.Leaf.create({ value: 1 });
    const branch = Tree.Branch.create({ kids: [leaf, Tree.Leaf.create({ value: 2 })] });

    expectTypeOf(branch.kids[0]).toEqualTypeOf<Tree | undefined>();
    expect(branch.kids[0]).toBe(leaf);
    expect(Tree.total(Tree.Branch.create({ kids: [branch, leaf] }))).toBe(4);
  });

  test("the enum's trait may hold the enum in its shape", () => {
    type Sized = Trait<"Sized", { kids: Rec<Node>[] }, { size: (self: Self) => number }>;
    const Sized = Trait.companion<Sized>().build();
    type Node = Enum<"Node", { Branch: { open: boolean }; Leaf: { v: number } }, Sized>;
    const Node = Enum.companion<Node>()
      .implTrait(Sized, () => ({ size: (n) => n.kids.length }))
      .build();

    const leaf = Node.Leaf.seal({ _tag: "Leaf", kids: [], v: 1 });
    const branch = Node.Branch.seal({ _tag: "Branch", kids: [leaf, leaf], open: true });
    expect(Node.dyn<Sized>(branch).size()).toBe(2);
  });

  test("a variant's trait may hold the enum in its shape", () => {
    type Sized = Trait<"Sized", { kids: Rec<Tree>[] }, { size: (self: Self) => number }>;
    const Sized = Trait.companion<Sized>().build();
    type Tree = Enum<"Tree", { Branch: Sized; Leaf: { v: number } }>;
    const Tree = Enum.companion<Tree>()
      .Branch.implTrait(Sized, () => ({ size: (b) => b.kids.length }))
      .build();

    const leaf = Tree.Leaf.seal({ _tag: "Leaf", v: 1 });
    const branch = Tree.Branch.seal({ _tag: "Branch", kids: [leaf, leaf] });
    expect(Tree.Branch.dyn<Sized>(branch).size()).toBe(2);
  });

  test("a variant and the shared fields may hold the enum under keys of their own", () => {
    type Node = Enum<
      "Node",
      { Branch: { children: Rec<Node>[] }; Leaf: { v: number } },
      { kids: Rec<Node>[] }
    >;
    const Node = Enum.companion<Node>().build();

    const leaf = Node.Leaf.seal({ _tag: "Leaf", kids: [], v: 1 });
    const branch = Node.Branch.seal({ _tag: "Branch", kids: [leaf], children: [leaf, leaf] });
    expect([branch.kids.length, branch.children.length]).toEqual([1, 2]);
  });
});

describe("equals", () => {
  test("compares payloads, tag included", () => {
    type Step = Enum<"Step", { Up: { n: number }; Down: { n: number } }>;
    const Step = Enum.companion<Step>().build();
    expect(equals(CIRCLE, Circle.create({ r: 2 }))).toBe(true);
    expect(equals<Step>(Step.Up.create({ n: 1 }), Step.Down.create({ n: 1 }))).toBe(false);
  });
});

describe("traits", () => {
  type Describable = Trait<"Describable", { id: string }, { describe: (self: Self) => string }>;
  const Describable = Trait.companion<Describable>().build();

  type Cmd = Enum<"Cmd", { Add: { n: number }; Del: { at: number } }, Describable>;
  const Cmd = Enum.companion<Cmd>()
    .implTrait(Describable, () => ({
      describe: (c): string =>
        Cmd.match(c, { Add: (a) => `add ${a.n}`, Del: (d) => `del ${d.at}` }),
    }))
    .build();

  const add = Cmd.Add.create({ id: "c1", n: 2 });

  test("the union implements the trait once, and matches inside it", () => {
    expect([Cmd.describe(add), Cmd.describe(Cmd.Del.create({ id: "c2", at: 1 }))]).toEqual([
      "add 2",
      "del 1",
    ]);
  });

  test("its member taking only the value has no form taking it last", () => {
    expectTypeOf(Cmd.describe).toEqualTypeOf<(self: Cmd) => string>();
  });

  test("a variant goes into a box like any other Val", () => {
    type User = Val<"User", Record<never, never>, Describable>;
    const User = Val.companion<User>()
      .implTrait(Describable, () => ({ describe: (u) => `user ${u.id}` }))
      .build();
    const party: Dyn<Describable>[] = [
      Cmd.dyn<Describable>(add),
      User.dyn<Describable>(User.seal({ id: "u1" })),
    ];
    expect(party.map((p) => p.describe())).toEqual(["add 2", "user u1"]);
  });

  test("every variant is an Impl of the union's trait", () => {
    expectTypeOf<Cmd>().toExtend<Impl<Describable>>();
  });

  test("a trait that implements everything itself takes no second argument", () => {
    type Labelled = Trait<"Labelled", { id: string }, { label: (self: Self) => string }>;
    const Labelled = Trait.companion<Labelled>()
      .impl(() => ({ label: (l) => `#${l.id}` }))
      .build();
    type Tick = Enum<"Tick", { Up: { n: number }; Down: { n: number } }, Labelled>;
    const Tick = Enum.companion<Tick>().implTrait(Labelled).build();
    expect(Tick.label(Tick.Up.create({ id: "t1", n: 1 }))).toBe("#t1");
  });

  test("a trait's fields come in without readonly", () => {
    type Tagged = Trait<"Tagged", { tags: string[] }>;
    type Note = Enum<"Note", { A: { n: number }; B: { s: string } }, Tagged>;
    expectTypeOf<PayloadOf<VariantOf<Note, "A">>>().toEqualTypeOf<{
      n: number;
      tags: string[];
      _tag: "A";
    }>();
  });

  test("a variant field that breaks the allowed-type rules is rejected", () => {
    // @ts-expect-error functions are not allowed
    type Bad = Enum<"Bad", { A: { run: () => void }; B: { n: number } }>;
    // @ts-expect-error functions are not allowed
    Enum.companion<Bad>().build();
  });

  test("a shared field that breaks the allowed-type rules is rejected at the declaration", () => {
    // @ts-expect-error functions are not allowed
    type Shared = Enum<"Shared", { A: { n: number }; B: { m: number } }, { run: () => void }>;
    expectTypeOf<Shared>().not.toBeNever();
  });

  test("a variant holding a type parameter is rejected at the declaration", () => {
    // @ts-expect-error the rules cannot check a type parameter
    type Generic<T> = Enum<"Generic", { A: { x: T }; B: { m: number } }>;
    expectTypeOf<Generic<string>>().not.toBeNever();
  });

  test("a shared field cannot redeclare a field the trait requires, whatever its type", () => {
    // @ts-expect-error the shared fields cannot redeclare the trait's field `id`
    type Same = Enum<"Same", { A: { n: number }; B: { s: string } }, { id: string } & Describable>;
    // @ts-expect-error the shared fields cannot redeclare the trait's field `id`
    type Bad = Enum<"Bad", { A: { n: number }; B: { s: string } }, { id: number } & Describable>;
    expectTypeOf<Same>().not.toBeNever();
    // @ts-expect-error the shared fields cannot redeclare the trait's field `id`
    Enum.companion<Bad>().build();
  });

  test("a trait the enum does not declare is rejected", () => {
    Enum.companion<Shape>()
      // @ts-expect-error the type does not declare this trait
      .implTrait(Describable, () => ({ describe: (_s) => "" }))
      .build();
  });

  describe("a trait that implements nothing of its own", () => {
    type Wired = Trait<"Wired", { id: string }, { toWire: (self: Self, sep: string) => string }>;
    const Wired = Trait.companion<Wired>().build();
    type Row = Enum<"Row", { Head: { n: number }; Body: { s: string } }, Wired>;

    test("is implemented through its companion", () => {
      const Row = Enum.companion<Row>()
        .implTrait(Wired, () => ({
          toWire: (r, sep): string =>
            Row.match(r, {
              Head: (h) => `${h.id}${sep}${h.n}`,
              Body: (b) => `${b.id}${sep}${b.s}`,
            }),
        }))
        .build();
      expect(Row.toWire(Row.Head.create({ id: "r1", n: 2 }), "-")).toBe("r1-2");
    });

    test("cannot be named as a type argument instead", () => {
      const toWire = (r: Row, sep: string) => r.id + sep;
      // @ts-expect-error implTrait takes the trait's companion, not a type argument
      Enum.companion<Row>().implTrait<Wired>({ toWire }).build();
    });

    test("nor be left out, with its members passed alone", () => {
      // `@ts-expect-error` alone would stay green: the call failed before this message existed too.
      // The message is the parameter's type, so passing it fixes the wording.
      const unnamed = "pass the trait's companion, then the members it leaves open";
      Enum.companion<Row>().implTrait(unnamed);
      Enum.companion<Row>()
        // @ts-expect-error the members alone do not say which trait they implement
        .implTrait({ toWire: (r: { id: string }) => r.id });
    });
  });

  describe("names a member may not take", () => {
    test("one another trait already answers to", () => {
      type Sized = Trait<"Sized", { id: string }, { size: (self: Self) => number }>;
      const Sized = Trait.companion<Sized>()
        .impl(() => ({ size: (s) => s.id.length }))
        .build();
      type Wide = Trait<"Wide", { id: string }, { size: (self: Self) => number }>;
      const Wide = Trait.companion<Wide>()
        .impl(() => ({ size: (w) => w.id.length * 2 }))
        .build();
      type Both = Enum<
        "Both",
        // @ts-expect-error two traits declare a member named `size`
        { A: { n: number }; B: { s: string } },
        Sized & Wide
      >;
      // The declaration is rejected, since no companion could implement both.
      expectTypeOf<VerdictOf<Both>>().toEqualTypeOf<
        Invalid<"two traits declare a member named `size`">
      >();
      expect([Sized, Wide]).toHaveLength(2);
    });

    describe("one a trait the enum declares answers to", () => {
      test("on the union", () => {
        Enum.companion<Cmd>()
          .implTrait(Describable, () => ({ describe: (c) => c.id }))
          // @ts-expect-error a trait the enum declares answers to this name
          .impl(() => ({ describe: (c) => c._tag }))
          .build();
        // The message is the parameter type, so passing the literal is what pins the wording.
        Enum.companion<Cmd>()
          .implTrait(Describable, () => ({ describe: (c) => c.id }))
          .impl(() => ({
            describe: null! as Invalid<"a trait the enum declares answers to this name">,
          }))
          .build();
      });

      test("on a variant", () => {
        Enum.companion<Cmd>()
          // @ts-expect-error same, on a variant
          .Add.impl(() => ({ describe: (a) => `${a.n}` }));
      });

      test("a name no trait answers to stays open", () => {
        Enum.companion<Cmd>()
          .Add.impl(() => ({ twice: (a) => a.n * 2 }))
          .implTrait(Describable, () => ({ describe: (c) => c.id }))
          .impl(() => ({ kind: (c) => c._tag }))
          .build();
      });
    });

    test("a companion that skipped a Final cannot be implemented", () => {
      type Fixed = Trait<
        "Fixed",
        { id: string },
        { stamp: Final<(self: Self) => string>; note: (self: Self) => string }
      >;
      type Card = Enum<"Card", { A: { n: number }; B: { s: string } }, Fixed>;
      Enum.companion<Card>()
        .implTrait(
          // @ts-expect-error this trait's companion has not implemented every member declared Final
          Trait.companion<Fixed>().build(),
          // Annotated because the first argument is the error: the implementation loses its
          // contextual type along with it. A healthy call needs neither annotation.
          () => ({ note: (c: VariantOf<Card, "A"> | VariantOf<Card, "B">) => c.id }),
        )
        .build();
    });
  });

  describe("a variant's own", () => {
    type Named = Trait<"Named", { label: string }, { named: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Item = Enum<"Item", { Book: { pages: number } & Named; Pen: { ink: string } }>;
    const Item = Enum.companion<Item>()
      .Book.implTrait(Named, () => ({ named: (b) => `${b.label}, ${b.pages} pages` }))
      .build();
    const book = Item.Book.create({ label: "Dune", pages: 412 });

    test("is declared in the variant's payload, and brings its fields there alone", () => {
      expectTypeOf<SeedFor<Item, "Book">>().toEqualTypeOf<{
        readonly pages: number;
        readonly label: string;
      }>();
      expectTypeOf<SeedFor<Item, "Pen">>().toEqualTypeOf<{ readonly ink: string }>();
    });

    test("a trait with no members cannot be boxed, and says so rather than naming a variant", () => {
      type Counted = Trait<"Counted", Record<never, never>, { counted: (self: Self) => number }>;
      const Counted = Trait.companion<Counted>().build();
      type Marker = Trait<"Marker", { mark: string }>;
      const Marker = Trait.companion<Marker>().build();
      type Marked = Enum<"Marked", { A: { n: number } }, Counted & Marker>;
      const Marked = Enum.companion<Marked>()
        .implTrait(Counted, () => ({ counted: (m) => m._tag.length }))
        .implTrait(Marker)
        .build();
      const a = Marked.A.create({ n: 1, mark: "m" });

      expect(Marked.dyn<Counted>(a).counted()).toBe(1);
      expectTypeOf<Parameters<typeof Marked.dyn<Marker>>[0]>().toEqualTypeOf<
        Invalid<"a trait with no members has nothing to box">
      >();
    });

    test("one every variant declares on its own boxes through each variant, not the union", () => {
      type Tagged = Enum<"Tagged", { A: { n: number } & Named; B: { s: string } & Named }>;
      const Tagged = Enum.companion<Tagged>()
        .A.implTrait(Named, () => ({ named: (a) => `${a.label}${a.n}` }))
        .B.implTrait(Named, () => ({ named: (b) => b.label + b.s }))
        .build();
      const a = Tagged.A.create({ label: "a", n: 1 });
      expect(Tagged.A.dyn<Named>(a).named()).toBe("a1");
      expectTypeOf(Tagged).not.toHaveProperty("dyn");
      expect("dyn" in Tagged).toBe(false);
    });

    test("an enum's trait and a variant's own box through their own companions", () => {
      type Counted = Trait<"Counted", Record<never, never>, { counted: (self: Self) => number }>;
      const Counted = Trait.companion<Counted>().build();
      type Mixed = Enum<"Mixed", { A: { n: number } & Named; B: { s: string } }, Counted>;
      const Mixed = Enum.companion<Mixed>()
        .A.implTrait(Named, () => ({ named: (a) => a.label }))
        .implTrait(Counted, () => ({ counted: (m) => m._tag.length }))
        .build();
      const a = Mixed.A.create({ label: "a", n: 1 });
      expect([Mixed.dyn<Counted>(a).counted(), Mixed.A.dyn<Named>(a).named()]).toEqual([1, "a"]);
      // @ts-expect-error a variant declares this trait, so box it through the variant
      Mixed.dyn<Named>(a);
      expectTypeOf<Parameters<typeof Mixed.dyn<Named>>[0]>().toEqualTypeOf<
        Invalid<"a variant declares this trait, so box it through the variant: `Enum.[Variant].dyn<Trait>(value)`">
      >();
      // @ts-expect-error the enum declares this trait, so box it through the enum
      Mixed.A.dyn<Counted>(a);
      type Other = Trait<"Other", Record<never, never>, { other: (self: Self) => number }>;
      expectTypeOf<Parameters<typeof Mixed.dyn<Other>>[0]>().toEqualTypeOf<
        Invalid<"this type does not declare the trait">
      >();
      expectTypeOf<Parameters<typeof Mixed.A.dyn<Named & Counted>>[0]>().toEqualTypeOf<
        Invalid<"the enum and the variant each declare some of these traits; box them separately">
      >();
      // Each `implTrait` is needed before `build`, the variant's as well as the enum's.
      const bare = Enum.companion<Mixed>();
      expectTypeOf(bare.build).toEqualTypeOf<
        Invalid<
          | 'the companion does not implement the trait "Counted"; add `.implTrait`'
          | 'the companion does not implement the trait "A.Named"; add `.implTrait`'
        >
      >();
      const counted = bare.implTrait(Counted, () => ({ counted: (m) => m._tag.length }));
      expectTypeOf(counted.build).toEqualTypeOf<
        Invalid<'the companion does not implement the trait "A.Named"; add `.implTrait`'>
      >();
    });

    test("is implemented on the variant, and boxes through its frame", () => {
      expect(Item.Book.named(book)).toBe("Dune, 412 pages");
      expect(Item.Book.dyn<Named>(book).named()).toBe("Dune, 412 pages");
    });

    test("makes that variant alone an Impl of it", () => {
      expectTypeOf<VariantOf<Item, "Book">>().toExtend<Impl<Named>>();
      expectTypeOf<VariantOf<Item, "Pen">>().not.toExtend<Impl<Named>>();
    });

    test("is not the union's", () => {
      expectTypeOf(Item).not.toHaveProperty("named");
      expectTypeOf(Item).not.toHaveProperty("dyn");
      expect("dyn" in Item).toBe(false);
      Enum.companion<Item>()
        // @ts-expect-error a variant declares this trait, so it implements the trait itself
        .implTrait(Named, () => ({ named: (i) => i._tag }));
    });

    test("its member may take the name of a field the variant holds", () => {
      type Paged = Trait<"Paged", Record<never, never>, { pages: (self: Self) => number }>;
      const Paged = Trait.companion<Paged>().build();
      type Shelf = Enum<"Shelf", { Book: { pages: number } & Paged; Pen: { ink: string } }>;
      const Shelf = Enum.companion<Shelf>()
        .Book.implTrait(Paged, () => ({ pages: (b) => b.pages * 2 }))
        .build();
      const book = Shelf.Book.create({ pages: 10 });
      expect([Shelf.Book.dyn<Paged>(book).pages(), book.pages]).toEqual([20, 10]);
    });

    test("it ends the variant's gates, and holds its names against `impl`", () => {
      const traited = Enum.companion<Item>().Book.implTrait(Named, () => ({
        named: (b) => b.label,
      }));
      expectTypeOf(traited.Book).not.toHaveProperty("implSeal");
      expectTypeOf(traited.Book).not.toHaveProperty("implCreate");
      // @ts-expect-error this name is already taken
      traited.Book.impl(() => ({ named: (b) => b.label }));
    });

    test("another variant does not declare it", () => {
      Enum.companion<Item>()
        // @ts-expect-error the type does not declare this trait
        .Pen.implTrait(Named, () => ({ named: (p) => p.ink }));
    });

    // Both would hold their own implementation, and `dyn` picks one by the companion it is passed,
    // so `Shape.dyn<Named>(c)` and `Shape.Circle.dyn<Named>(c)` would disagree.
    test("a trait the enum declares cannot be declared again on a variant", () => {
      // @ts-expect-error a variant cannot declare a trait the enum declares
      type Twice = Enum<"Twice", { A: { n: number } & Named; B: { s: string } }, Named>;
      // @ts-expect-error a variant cannot declare a trait the enum declares
      Enum.companion<Twice>().build();
    });
  });
});

// On the builder and the companion, a variant named after a step or a function is a property of
// that step or function. `.impl(…)` is the step, and `.impl.implSeal(…)` the variant's.
describe("a variant may be named after the library's steps and functions", () => {
  type Cmd = Enum<
    "Cmd",
    {
      tag: { n: number };
      impl: { n: number };
      implAssoc: { n: number };
      build: { n: number };
      seal: { n: number };
      create: { n: number };
      match: { n: number };
      then: { n: number };
    }
  >;
  const Cmd = Enum.companion<Cmd>()
    .impl.implSeal((v, seal) => seal({ ...v, n: v.n + 1 }))
    .tag.impl(() => ({ twice: (c) => c.n * 2 }))
    .build.impl(() => ({ twice: (c) => c.n * 2 }))
    .implAssoc.implAssoc(() => ({ zero: () => 0 }))
    .seal.impl(() => ({ twice: (c) => c.n * 2 }))
    .implCreate(() => ({ _tag: "create" as const, n: 0 }))
    .impl(() => ({ named: (c) => c._tag }))
    .build();

  test("a step's name", () => {
    expect(Cmd.impl.create({ n: 1 })).toEqual({ _tag: "impl", n: 2 });
    expect(Cmd.tag.twice(Cmd.tag.create({ n: 2 }))).toBe(4);
    expect(Cmd.build.twice(Cmd.build.create({ n: 3 }))).toBe(6);
    expect(Cmd.named(Cmd.build.create({ n: 3 }))).toBe("build");
    expect(Cmd.implAssoc.zero()).toBe(0);
  });

  test("`seal`, `create` and `match`, which stay the enum's when called", () => {
    const sealed = Cmd.seal.create({ n: 1 });
    expect(Cmd.seal({ _tag: "seal", n: 1 })).toEqual(sealed);
    expect(Cmd.seal.twice(sealed)).toBe(2);
    expect(Cmd.create()).toEqual({ _tag: "create", n: 0 });
    expect(Cmd.create.create({ n: 1 })).toEqual({ _tag: "create", n: 1 });
    expect(Cmd.match(Cmd.match.create({ n: 1 }), { match: (m) => m.n, _: () => 0 })).toBe(1);
  });

  // The frame's own property hides the function's own one, which `Object.assign` cannot replace.
  test("a member named after a function's own property is the member", () => {
    type Named = Enum<"Named", { seal: { n: number }; Other: { n: number } }>;
    const Named = Enum.companion<Named>()
      .seal.impl(() => ({ name: (c) => `n${c.n}`, length: (c) => c.n }))
      .build();
    const sealed = Named.seal.create({ n: 3 });
    expect([Named.seal.name(sealed), Named.seal.length(sealed)]).toEqual(["n3", 3]);
  });

  test("a private `seal` removes the enum's `seal` and keeps the variant's frame", () => {
    type Hidden = Enum<"Hidden", { seal: { n: number }; Other: { n: number } }>;
    const Hidden = Enum.companion<Hidden>().option<Private<"seal">>().build();
    // @ts-expect-error This expression is not callable
    Hidden.seal({ _tag: "seal", n: 1 });
    expect(Hidden.seal.create({ n: 1 })).toEqual({ _tag: "seal", n: 1 });
  });

  // A frame is not a function, so the companion is not a thenable.
  test("`then`", () => {
    expect(Cmd.then.create({ n: 1 })).toEqual({ _tag: "then", n: 1 });
  });

  test("`_`, which is that variant's handler, with `[Otherwise]` handling the rest", () => {
    type Wild = Enum<"Wild", { _: { n: number }; A: { n: number }; B: { n: number } }>;
    const Wild = Enum.companion<Wild>().build();
    const read = (w: Wild) =>
      Wild.match(w, {
        _: (u) => {
          expectTypeOf(u).toEqualTypeOf<VariantOf<Wild, "_">>();
          return "_";
        },
        [Otherwise]: (rest) => rest._tag,
      });
    expect([read(Wild._.create({ n: 1 })), read(Wild.A.create({ n: 1 }))]).toEqual(["_", "A"]);
    const byTag = (tag: "_" | "A") =>
      Wild[Tag].match(tag, { _: () => "_", [Otherwise]: () => "rest" });
    expect([byTag("_"), byTag("A")]).toEqual(["_", "rest"]);
    // @ts-expect-error Property 'A' is missing
    Wild.match(Wild.A.create({ n: 1 }), { _: () => 0 });
  });

  test("any string the library once kept", () => {
    type Kept = Enum<"Kept", { __valof_traits: { n: number }; Other: { n: number } }>;
    const Kept = Enum.companion<Kept>().build();
    expect(Kept.__valof_traits.create({ n: 1 })).toEqual({ _tag: "__valof_traits", n: 1 });
  });
});

// Each check goes on the companion. A broken declaration stops satisfying the constraint, and the
// companion is the line the user writes.
describe("a broken declaration", () => {
  // The member would replace the variant or `match` at run time, under the library's type.
  test("a trait member may not take a variant's name, nor `match`", () => {
    type Sq = Trait<"Sq", Record<never, never>, { Square: (self: Self) => string }>;
    type Sized = Trait<"Sized", Record<never, never>, { size: (self: Self) => number }>;
    // @ts-expect-error a trait member cannot take a variant's name
    type Boxy = Enum<"Boxy", { Circle: { r: number }; Square: { side: number } }, Sq & Sized>;
    // @ts-expect-error a trait member cannot take a variant's name
    Enum.companion<Boxy>().build();

    type Matcher = Trait<"Matcher", Record<never, never>, { match: (self: Self) => string }>;
    // @ts-expect-error a trait member cannot take the name `match`
    type Coin = Enum<"Coin", { Heads: { n: number }; Tails: { n: number } }, Matcher>;
    // @ts-expect-error a trait member cannot take the name `match`
    Enum.companion<Coin>().build();
  });

  test("an enum needs a variant", () => {
    // @ts-expect-error an enum needs a variant
    expectTypeOf<Enum<"Empty", Record<never, never>>>().toEqualTypeOf<never>();
  });

  test("a variant's payload must be a record of fields", () => {
    // `@ts-expect-error` alone would stay green, since `AnyEnum` rejects any fault. Intersecting
    // with it reads the fault back out of the name.
    type Fault = Invalid<"a variant's payload must be a record of fields">;
    // @ts-expect-error a variant's payload must be a record of fields
    type Primitive = Enum<"Primitive", { One: number; Two: { n: number } }>;
    // @ts-expect-error a variant's payload must be a record of fields
    Enum.companion<Primitive>().build();
    expectTypeOf<NameOf<Primitive & AnyEnum>>().toEqualTypeOf<Fault & string>();

    // @ts-expect-error a variant's payload must be a record of fields
    type Listed = Enum<"Listed", { Many: string[]; Other: { n: number } }>;
    // @ts-expect-error same, for an array
    Enum.companion<Listed>().build();
    expectTypeOf<NameOf<Listed & AnyEnum>>().toEqualTypeOf<Fault & string>();

    // A primitive intersected with `{}` is still a primitive.
    // @ts-expect-error a variant's payload must be a record of fields
    type Open = Enum<"Open", { One: string & {}; Two: { n: number } }>;
    expectTypeOf<NameOf<Open & AnyEnum>>().toEqualTypeOf<Fault & string>();
  });

  test("a variant field no value fits is rejected at the declaration", () => {
    // @ts-expect-error no value fits `a`
    type Own = Enum<"Own", { A: { a: never }; B: { n: number } }>;
    // @ts-expect-error no value fits `a`
    type Both = Enum<"Both", { A: { a: string } & { a: number }; B: { n: number } }>;
    expectTypeOf<Own | Both>().not.toBeNever();
  });

  test("a variant cannot declare a shared field, whatever its type", () => {
    // @ts-expect-error a variant cannot redeclare the shared field `id`
    type Same = Enum<"Same", { One: { id: string }; Two: { n: number } }, { id: string }>;
    // @ts-expect-error a variant cannot redeclare the shared field `id`
    type Narrow = Enum<"Narrow", { One: { id: "a" }; Two: { n: number } }, { id: string }>;
    // @ts-expect-error a variant cannot redeclare the shared field `id`
    type Contrary = Enum<"Contrary", { One: { id: number }; Two: { n: number } }, { id: string }>;
    expectTypeOf<Same | Narrow>().not.toBeNever();
    // @ts-expect-error a variant cannot redeclare the shared field `id`
    Enum.companion<Contrary>().build();
  });

  test("nor a field the enum's trait requires, which every variant holds too", () => {
    type Id = Trait<"WideId", { id: string }, { show: (self: Self) => string }>;
    // @ts-expect-error a variant cannot redeclare the shared field `id`
    type Wide = Enum<"Wide", { X: { id: string | number }; Y: { n: number } }, Id>;
    // @ts-expect-error a variant cannot redeclare the shared field `id`
    type Same = Enum<"Same", { X: { id: string }; Y: { n: number } }, Id>;
    expectTypeOf<Wide | Same>().not.toBeNever();
  });

  // Reading both fields to intersect them would resolve the enum while it is being declared.
  test("a variant and the shared fields holding the enum under one key report the key", () => {
    // @ts-expect-error a variant cannot redeclare the shared field `kids`
    type Node = Enum<"Node", { A: { kids: Rec<Node>[] }; B: { v: number } }, { kids: Rec<Node>[] }>;
    expectTypeOf<Node>().not.toBeAny();
  });

  test("a variant and the enum's trait holding the enum under one key report the key", () => {
    type Sized = Trait<"RecSized", { kids: Rec<Grown>[] }, { size: (self: Self) => number }>;
    // @ts-expect-error a variant cannot redeclare the shared field `kids`, which the trait adds
    type Grown = Enum<"Grown", { A: { kids: Rec<Grown>[] }; B: { v: number } }, Sized>;
    expectTypeOf<Grown>().not.toBeAny();
  });

  test("a variant cannot declare a field its own trait requires", () => {
    type Named = Trait<"OwnNamed", { label: string }, { named: (self: Self) => string }>;
    // @ts-expect-error a payload cannot redeclare the trait's field `label`
    type Own = Enum<"Own", { A: { label: string } & Named; B: { n: number } }>;
    expectTypeOf<Own>().not.toBeNever();
  });

  test("the tag may not take a name a payload or a shared field holds", () => {
    // @ts-expect-error the tag cannot take the name of a field the payload holds
    type Clash = Enum<"Clash", { One: { _tag: string }; Two: { n: number } }>;
    // @ts-expect-error the tag cannot take the name of a field the payload holds
    Enum.companion<Clash>().build();

    type SharedClash = Enum<
      "SharedClash",
      { One: { n: number }; Two: { n: number } },
      // @ts-expect-error the tag cannot take the name of a shared field
      { _tag: string }
    >;
    // @ts-expect-error the tag cannot take the name of a shared field
    Enum.companion<SharedClash>().build();

    type Tagged = Trait<"Tagged", { _tag: number }>;
    // @ts-expect-error the tag cannot take the name of a field the payload holds
    type TraitClash = Enum<"TraitClash", { One: { n: number } & Tagged; Two: { n: number } }>;
    expectTypeOf<NameOf<TraitClash & AnyEnum>>().toEqualTypeOf<
      Invalid<"the tag cannot take the name of a field the payload holds"> & string
    >();
  });

  // Each reads the fault from the name, since `@ts-expect-error` passes on any error.
  test("an enum's name and the tag's name are one string literal, and a variant's name is a string", () => {
    type Fault<M extends string> = Invalid<M> & string;
    // @ts-expect-error a variant's name must be a string
    type Numbered = Enum<"Numbered", { Ok: { n: number }; 404: { path: string } }>;
    expectTypeOf<NameOf<Numbered & AnyEnum>>().toEqualTypeOf<
      Fault<"a variant's name must be a string">
    >();
    // @ts-expect-error a variant's name must be a string
    type OnlyNumbers = Enum<"OnlyNumbers", { 200: { n: number }; 404: { path: string } }>;
    expectTypeOf<OnlyNumbers>().not.toBeNever();
    const key: unique symbol = Symbol("key");
    // @ts-expect-error a variant's name must be a string
    type Symbolic = Enum<"Symbolic", { A: { n: number }; B: { n: number }; [key]: { s: string } }>;
    expectTypeOf<NameOf<Symbolic & AnyEnum>>().toEqualTypeOf<
      Fault<"a variant's name must be a string">
    >();
    type Variants = { A: { n: number }; B: { m: number } };
    // @ts-expect-error an enum's name must be one string literal
    type Either = Enum<"Left" | "Right", Variants>;
    // @ts-expect-error an enum's name must be one string literal
    type Any = Enum<string, Variants>;
    // @ts-expect-error the tag's name must be one string literal
    type Tags = Enum<"Tags", Variants, Tag<"k" | "t">>;
    // @ts-expect-error the tag's name must be one string literal
    type Keys = Enum<"Keys", Variants, Tag<string>>;
    expectTypeOf<Either | Any | Tags | Keys>().not.toBeNever();
    // `any` and `never` satisfy every constraint, so the verdict alone reports them.
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<NameOf<Enum<any, Variants> & AnyEnum>>().toEqualTypeOf<
      Fault<"an enum's name must be one string literal">
    >();
    // @ts-expect-error the tag's name must be one string literal
    expectTypeOf<NameOf<Enum<"Loose", Variants, Tag<never>> & AnyEnum>>().toEqualTypeOf<
      Fault<"the tag's name must be one string literal">
    >();
    // `Tag<any>` passes the tag's own constraint, and must not be reported as a field the payload holds.
    // @ts-expect-error the tag's name must be one string literal
    // oxlint-disable-next-line no-explicit-any -- the case under test
    type Untagged = Enum<"Untagged", Variants, Tag<any>>;
    expectTypeOf<NameOf<Untagged & AnyEnum>>().toEqualTypeOf<
      Fault<"the tag's name must be one string literal">
    >();
  });

  test("a variant's payload cannot be a Val", () => {
    type Inner = Val<"Inner", { a: number }>;
    // @ts-expect-error a variant's payload cannot be a Val
    type Wrapped = Enum<"Wrapped", { X: Inner; Y: { b: number } }>;
    expectTypeOf<Wrapped>().not.toBeNever();
  });

  test("a variant's payload and the shared fields cannot be a `Rec`", () => {
    type Inner = Val<"RecInner", { a: number }>;
    // @ts-expect-error a variant's payload cannot be a `Rec`
    type Held = Enum<"Held", { X: Rec<Inner>; Y: { b: number } }>;
    expectTypeOf<NameOf<Held & AnyEnum>>().toEqualTypeOf<
      Invalid<"a variant's payload cannot be a `Rec`; write its fields"> & string
    >();
    // @ts-expect-error a variant's payload cannot be a `Rec`
    type Plain = Enum<"Plain", { X: Rec<string>; Y: { b: number } }>;
    expectTypeOf<NameOf<Plain & AnyEnum>>().toEqualTypeOf<
      Invalid<"a variant's payload cannot be a `Rec`; write its fields"> & string
    >();

    // @ts-expect-error the shared fields cannot be a `Rec`
    type Shared = Enum<"SharedRec", { A: { a: number }; B: { b: string } }, Rec<Inner>>;
    expectTypeOf<DeclarableShared<Rec<Inner>>>().toEqualTypeOf<
      Invalid<"the shared fields cannot be a `Rec`; write its fields">
    >();
    expectTypeOf<Shared>().not.toExtend<AnyEnum>();
  });

  test("the shared fields must be a record of fields", () => {
    // @ts-expect-error the shared fields must be a record of fields
    type Stringy = Enum<"Stringy", { A: { a: number }; B: { b: string } }, string>;
    // @ts-expect-error the shared fields must be a record of fields
    type Listy = Enum<"Listy", { A: { a: number }; B: { b: string } }, string[]>;
    expectTypeOf<Stringy | Listy>().not.toExtend<AnyEnum>();
    type Fault = Invalid<"the shared fields must be a record of fields">;
    expectTypeOf<DeclarableShared<string>>().toEqualTypeOf<Fault>();
    expectTypeOf<DeclarableShared<string[]>>().toEqualTypeOf<Fault>();
  });

  test("the shared fields cannot be a Val or an enum", () => {
    type Money = Val<"SharedMoney", { cents: number }>;
    // @ts-expect-error the shared fields cannot be a Val
    type Priced = Enum<"Priced", { A: { a: number }; B: { b: string } }, Money>;
    type Inner = Enum<"SharedInner", { C: { c: number }; D: { d: number } }>;
    // @ts-expect-error nor an enum
    type Nested = Enum<"Nested", { A: { a: number }; B: { b: string } }, Inner>;
    expectTypeOf<Priced | Nested>().not.toExtend<AnyEnum>();
    type Fault = Invalid<"the shared fields cannot be a Val or an enum; write its fields">;
    expectTypeOf<DeclarableShared<Money>>().toEqualTypeOf<Fault>();
    // An enum is a union of Vals, but gets this message without "the shared fields cannot be a union".
    expectTypeOf<DeclarableShared<Inner>>().toEqualTypeOf<Fault>();

    // The variants do not read the Val's fields as shared ones, so the error stays on the third argument.
    type Overlapping = Enum<
      "Overlapping",
      { A: { cents: number }; B: { b: string } },
      // @ts-expect-error the shared fields cannot be a Val
      Money
    >;
    expectTypeOf<Overlapping>().not.toExtend<AnyEnum>();
  });

  test("the shared fields get one fault, not `never`", () => {
    // The members of this union also break the payload rules, and two messages would intersect to `never`.
    type Mixed = { id: string } | { id: () => void };
    expectTypeOf<DeclarableShared<Mixed>>().toEqualTypeOf<
      Invalid<"the shared fields cannot be a union">
    >();
  });

  test("a variant's payload and the shared fields keyed by any string name `Val.Record`", () => {
    // @ts-expect-error a variant's payload cannot be keyed by any string
    type Rows = Enum<"Rows", { A: Record<string, number>; B: { b: string } }>;
    expectTypeOf<NameOf<Rows & AnyEnum>>().toEqualTypeOf<
      Invalid<"a variant's payload cannot be keyed by any string; hold a `Val.Record` in a field"> &
        string
    >();
    // @ts-expect-error nor the shared fields
    type Shared = Enum<"Shared", { A: { a: number }; B: { b: string } }, Record<string, number>>;
    expectTypeOf<Shared>().not.toExtend<AnyEnum>();
  });

  test("the variants are keys, not an index signature", () => {
    // @ts-expect-error a variant's name must be one string literal
    type Open = Enum<"Open", Record<string, { a: number }>>;
    // @ts-expect-error a variant's name must be one string literal
    type Prefixed = Enum<"Prefixed", { [k: `V${string}`]: { a: number } }>;
    expectTypeOf<Open | Prefixed>().not.toBeNever();
  });

  // Two different `Tag`s intersect to `never`, which no constraint rejects.
  test("the third type argument cannot be `any` or `never`", () => {
    type Fault =
      Invalid<"the third type argument cannot be `any` or `never`; two `Tag`s intersect to `never`"> &
        string;
    type Variants = { A: { n: number }; B: { m: number } };
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<NameOf<Enum<"Loose", Variants, any> & AnyEnum>>().toEqualTypeOf<Fault>();
    type Tags = Enum<"Tags", Variants, Tag<"k"> & Tag<"j">>;
    expectTypeOf<NameOf<Tags & AnyEnum>>().toEqualTypeOf<Fault>();
    expectTypeOf<VerdictOf<Tags>>().toEqualTypeOf<true>();
    // The variants are still read against the default tag.
    type Clash = Enum<
      "Clash",
      // @ts-expect-error the tag cannot take the name of a field the payload holds
      { A: { _tag: string }; B: { k: number } },
      // oxlint-disable-next-line no-explicit-any -- the case under test
      any
    >;
    expectTypeOf<Clash>().not.toBeNever();
  });

  test("the variants cannot be `any` or `never`", () => {
    type Fault = Invalid<"an enum's variants cannot be `any` or `never`"> & string;
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<NameOf<Enum<"Loose", any> & AnyEnum>>().toEqualTypeOf<Fault>();
    expectTypeOf<NameOf<Enum<"Empty", never> & AnyEnum>>().toEqualTypeOf<Fault>();
  });

  // A broken name, tag or set of variants is the enum's fault alone, not each variant's.
  test("a broken enum leaves its variants valid", () => {
    type Variants = { A: { n: number }; B: { m: number } };
    // @ts-expect-error the tag's name must be one string literal
    // oxlint-disable-next-line no-explicit-any -- the case under test
    type Untagged = Enum<"Untagged", Variants, Tag<any>>;
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<VerdictOf<Enum<any, Variants>>>().toEqualTypeOf<true>();
    expectTypeOf<VerdictOf<Untagged>>().toEqualTypeOf<true>();
    // oxlint-disable-next-line no-explicit-any -- the case under test
    expectTypeOf<VerdictOf<Enum<"Loose", any>>>().toEqualTypeOf<true>();
    expectTypeOf<VerdictOf<Enum<"Empty", never>>>().toEqualTypeOf<true>();
  });

  test("the shared fields cannot be `unknown`", () => {
    // @ts-expect-error `unknown` is not a plain value
    type Unknown = Enum<"Unknown", { A: { n: number }; B: { m: number } }, unknown>;
    expectTypeOf<Unknown>().not.toBeNever();
  });

  test("the shared fields are one object type, not a union", () => {
    type Keyed = Enum<
      "Keyed",
      { A: { n: number }; B: { m: number } },
      // @ts-expect-error the shared fields cannot be a union
      { id: string } | { key: string }
    >;
    expectTypeOf<NameOf<Keyed & AnyEnum>>().toEqualTypeOf<
      Invalid<"the shared fields cannot be a union"> & string
    >();
    type Widened = Enum<
      "Widened",
      { A: { n: number }; B: { m: number } },
      // @ts-expect-error even where one object holds every key of the other
      { a: number } | { a: number; b: string }
    >;
    type Optional = Enum<
      "Optional",
      { A: { n: number }; B: { m: number } },
      // @ts-expect-error even where each object is assignable to the other
      { a: number } | { a: number; b?: string }
    >;
    expectTypeOf<Widened | Optional>().not.toBeNever();
  });

  test("`option` takes one option or a union, on the enum and on a variant", () => {
    const b = Enum.companion<Shape>();
    // @ts-expect-error name an option
    b.option();
    // @ts-expect-error two `Private`s joined with `&` are `never`
    b.option<Private<"seal"> & Private<"create">>();
    // @ts-expect-error nor another option with one
    b.option<Private<"seal"> & Unpatchable<"r">>();
    // @ts-expect-error name an option
    b.Circle.option();
    // @ts-expect-error the same on a variant
    b.Circle.option<Private<"create"> & Private<"fromRaw">>();
    // @ts-expect-error `&` keeps only the names both hold
    b.option<Private<"seal" | "create"> & Private<"create">>();
    // @ts-expect-error the same on a variant
    b.Circle.option<Private<"create" | "fromRaw"> & Private<"create">>();
    // oxlint-disable-next-line no-explicit-any -- the case under test
    type Loose = any;
    // @ts-expect-error the option cannot be `any`
    b.option<Loose>();
    // @ts-expect-error nor on a variant
    b.Circle.option<Loose>();
  });

  test("an object under an `Unpatchable` key is read-only all the way down", () => {
    type Parcel = Enum<
      "HeldParcel",
      { Sent: { by: { no: number } }; Lost: {} },
      { to: { zip: number } }
    >;
    const Parcel = Enum.companion<Parcel>()
      .option<Unpatchable<"to">>()
      .Sent.option<Unpatchable<"by">>()
      .build();
    // Not run: each would write past the draft.
    const rejected = (sent: VariantOf<Parcel, "Sent">) => [
      // @ts-expect-error a field of the object the enum's option holds
      Parcel.Sent.patch(sent, (d) => void (d.to.zip = 2)),
      // @ts-expect-error and of the one the variant's holds
      Parcel.Sent.patch(sent, (d) => void (d.by.no = 2)),
    ];
    expectTypeOf(rejected).toBeFunction();
  });

  test("a companion takes one enum, not a union of them", () => {
    type Left = Enum<"Left", { A: { n: number }; B: { m: number } }>;
    type Right = Enum<"Right", { C: { n: number }; D: { m: number } }>;
    // @ts-expect-error a companion builds one enum
    Enum.companion<Left | Right>().build();
  });

  test("a companion takes the whole enum, not some of its variants", () => {
    // @ts-expect-error a companion builds the whole enum, not some of its variants
    Enum.companion<VariantOf<Shape, "Circle">>();
    type Trio = Enum<"Trio", { A: { n: number }; B: { s: string }; C: { b: boolean } }>;
    // @ts-expect-error two of the three are not the enum either
    Enum.companion<VariantOf<Trio, "A" | "B">>();
    Enum.companion<VariantOf<Trio, "A" | "B" | "C">>();
  });

  test("a companion takes an enum, not a Val", () => {
    type Plain = Val<"Plain", { n: number }>;
    // @ts-expect-error a Val is built by `Val.companion`
    Enum.companion<Plain>();
  });

  test("a variant takes no companion of its own, and neither does the union", () => {
    // @ts-expect-error a variant is built by its enum's companion
    Val.companion<VariantOf<Shape, "Circle">>().build();
    // @ts-expect-error same, for the union
    Val.companion<Shape>().build();
  });
});

/** Stands in for a helper that takes a schema whose output is `O`. */
const helped =
  <O>() =>
  <V>(input: O, seal: (value: O) => V): { sealed: V } => ({ sealed: seal(input) });

describe("a variant's seal", () => {
  type Money = Enum<"Money", { Cash: { yen: number }; Card: { limit: number } }, { id: string }>;
  const Money = Enum.companion<Money>()
    .Cash.implSeal((p, seal) => {
      expectTypeOf(p._tag).toEqualTypeOf<"Cash">();
      expectTypeOf(seal).returns.toEqualTypeOf<VariantOf<Money, "Cash">>();
      return p.yen > 0 ? seal(p) : new RangeError("yen must be positive");
    })
    .Cash.impl(() => ({ doubled: (c) => c.yen * 2 }))
    .build();

  test("takes the payload with its tag, and its return propagates", () => {
    const cash = Money.Cash.seal({ id: "m1", yen: 100, _tag: "Cash" });
    expectTypeOf(cash).toEqualTypeOf<VariantOf<Money, "Cash"> | RangeError>();
    expect(cash).toEqual({ id: "m1", yen: 100, _tag: "Cash" });
    expect(Money.Cash.seal({ id: "m1", yen: 0, _tag: "Cash" })).toBeInstanceOf(RangeError);
  });

  test("`seal` on the enum runs the seal of the variant the tag names", () => {
    const sealed = Money.seal({ id: "m1", yen: 1, _tag: "Cash" });
    expectTypeOf(sealed).toEqualTypeOf<
      VariantOf<Money, "Cash"> | VariantOf<Money, "Card"> | RangeError
    >();
    expect(sealed).toEqual({ id: "m1", yen: 1, _tag: "Cash" });
    expect(Money.seal({ id: "m1", yen: 0, _tag: "Cash" })).toBeInstanceOf(RangeError);
  });

  test("what it passes on is what the value holds", () => {
    const Rounded = Enum.companion<Shape>()
      .Circle.implSeal((c, seal) => seal({ ...c, r: Math.abs(c.r) }))
      .build();
    expect(Rounded.Circle.create({ r: -2 })).toEqual({ r: 2, _tag: "Circle" });
  });

  test("a variant that wrote none keeps the default seal", () => {
    const card = Money.Card.seal({ id: "m2", limit: 5, _tag: "Card" });
    expectTypeOf(card).toEqualTypeOf<VariantOf<Money, "Card">>();
    expect(card).toEqual({ id: "m2", limit: 5, _tag: "Card" });
  });

  test("`patch` derives through the same seal, and an empty one keeps the value", () => {
    const cash = Money.Cash.create({ id: "m1", yen: 100 }) as VariantOf<Money, "Cash">;
    expect(
      Money.Cash.patch(cash, (d) => {
        d.yen = 5;
      }),
    ).toEqual({ id: "m1", yen: 5, _tag: "Cash" });
    expect(
      Money.Cash.patch(cash, (d) => {
        d.yen = -1;
      }),
    ).toBeInstanceOf(RangeError);
    expect(
      Money.Cash.patch(cash, (d) => {
        d.yen = 100;
      }),
    ).toBe(cash);
  });

  test("a seal whose return can be awaited is rejected", () => {
    Enum.companion<Money>()
      // @ts-expect-error a seal is synchronous
      .Cash.implSeal(async (p, seal) => seal(p))
      .build();
  });

  test("a seal whose parameter is not the payload is rejected, on a variant and on the enum", () => {
    type Refused =
      Invalid<"a seal's parameter is the payload; remove its annotation, or write the payload's type">;
    const builder = Enum.companion<Money>();
    type OnCash<P> = Parameters<typeof builder.Cash.implSeal<[P], unknown>>[0];
    type OnEnum<P> = Parameters<typeof builder.implSeal<[P], unknown>>[0];
    type Cash = { id: string; yen: number; _tag: "Cash" };
    type Card = { id: string; limit: number; _tag: "Card" };
    expectTypeOf<OnCash<unknown>>().toExtend<Refused>();
    expectTypeOf<OnCash<Cash & { note?: string }>>().toExtend<Refused>();
    expectTypeOf<OnEnum<unknown>>().toExtend<Refused>();
    // `limit` belongs to the other variant, and `note` to neither.
    expectTypeOf<OnEnum<(Cash & { limit?: number }) | Card>>().toExtend<Refused>();
    expectTypeOf<OnEnum<Cash | (Card & { note?: string })>>().toExtend<Refused>();
    // `y` is in the other variant's `m`.
    type Deep = Enum<"Deep", { A: { m: { x: 1 } }; B: { m: { x: 1; y: 1 } } }>;
    const deep = Enum.companion<Deep>();
    type Merged = { _tag: "A"; m: { x: 1; y?: 1 } } | { _tag: "B"; m: { x: 1; y: 1 } };
    expectTypeOf<Parameters<typeof deep.implSeal<[Merged], unknown>>[0]>().toExtend<Refused>();
    // The other variant has no `m`.
    type Lone = Enum<"Lone", { A: { m: { x: 1 } }; B: { n: 1 } }>;
    const lone = Enum.companion<Lone>();
    type Longer = { _tag: "A"; m: { x: 1; y?: 1 } } | { _tag: "B"; n: 1 };
    expectTypeOf<Parameters<typeof lone.implSeal<[Longer], unknown>>[0]>().toExtend<Refused>();

    // @ts-expect-error a plugin's seal is checked too
    builder.use((s) => s.implSeal((money: unknown, seal) => seal(money as never)));
    // @ts-expect-error same, on a variant
    builder.Cash.use((s) => s.implSeal((cash: unknown, seal) => seal(cash as never)));

    builder.Cash.implSeal((cash: Cash, seal) => seal(cash));
    // oxlint-disable-next-line no-explicit-any -- the case under test
    const Loose = builder.implSeal((money: any, seal) => seal(money)).build();
    // @ts-expect-error `id` and `yen` are missing
    Loose.seal({ _tag: "Cash" });
    builder.implSeal((money: Cash | Card, seal) => seal(money));
  });

  test("a second parameter that is not the default seal is rejected, even an object of options", () => {
    Enum.companion<Money>()
      // @ts-expect-error `options` would receive the default seal
      .Cash.implSeal((p: { readonly yen: number }, _options?: { strict?: boolean }) => p)
      .build();
    Enum.companion<Money>()
      // @ts-expect-error same, on the enum
      .implSeal((p: { readonly id: string }, _options?: { strict?: boolean }) => p)
      .build();
  });

  test("a seal may leave out the default seal, or take it as an optional parameter", () => {
    type Cash = VariantOf<Money, "Cash">;
    type Tagged = { readonly id: string; readonly yen: number; readonly _tag: "Cash" };
    const raw: Tagged = { id: "m1", yen: 100, _tag: "Cash" };
    const One = Enum.companion<Money>()
      .Cash.implSeal((c) => c.yen)
      .implSeal((m) => m.id)
      .build();
    const Optional = Enum.companion<Money>()
      .Cash.implSeal((c, seal?: (c: Tagged) => Cash) => seal?.(c))
      .build();

    expectTypeOf(One.Cash.seal(raw)).toEqualTypeOf<number>();
    expect(One.Cash.seal(raw)).toBe(100);
    expectTypeOf(One.seal(raw)).toEqualTypeOf<string>();
    expect(One.seal(raw)).toBe("m1");
    expectTypeOf(Optional.Cash.seal(raw)).toEqualTypeOf<Cash | undefined>();
    expect(Optional.Cash.seal(raw)).toEqual(raw);
  });

  test("a generic helper's return type holds the variant", () => {
    const Helped = Enum.companion<Money>()
      .Cash.implSeal(helped<{ _tag: "Cash"; id: string; yen: number }>())
      .build();
    const cash = Helped.Cash.create({ id: "m1", yen: 100 });
    expectTypeOf(cash).toEqualTypeOf<{ sealed: VariantOf<Money, "Cash"> }>();
    expect(cash).toEqual({ sealed: { id: "m1", yen: 100, _tag: "Cash" } });
    expectTypeOf(Helped.seal).returns.toEqualTypeOf<
      { sealed: VariantOf<Money, "Cash"> } | VariantOf<Money, "Card">
    >();
    Enum.companion<Money>()
      // @ts-expect-error the helper seals another variant
      .Cash.implSeal(helped<{ _tag: "Card"; id: string; limit: number }>())
      .build();
  });

  test("a variant's member reaching the enum names the companion and annotates its return", () => {
    const Twinned = Enum.companion<Shape>()
      .Circle.impl(() => ({ twin: (c): Shape => Twinned.Square.create({ side: c.r }) }))
      .build();
    expect(Twinned.Circle.twin(CIRCLE)).toEqual({ side: 2, _tag: "Square" });
  });
});

describe("the enum's seal", () => {
  type Money = Enum<"Money", { Cash: { yen: number }; Card: { limit: number } }, { id: string }>;
  type Wire = SealedPayload<Money>;
  const ran: string[] = [];
  const Money = Enum.companion<Money>()
    .Cash.implSeal((c, seal) => {
      ran.push("Cash");
      return c.yen > 0 ? seal(c) : new RangeError("yen must be positive");
    })
    .implSeal((input, seal) => {
      ran.push("enum");
      expectTypeOf(seal).returns.toEqualTypeOf<
        VariantOf<Money, "Cash"> | VariantOf<Money, "Card"> | RangeError
      >();
      return ["Cash", "Card"].includes(input._tag) ? seal(input) : new TypeError("no such variant");
    })
    .implCreate((yen: number) => ({ _tag: "Cash" as const, id: "m", yen }))
    .build();

  test("runs in `seal` before the tag selects a variant, so it can reject the tag", () => {
    ran.length = 0;
    expect(Money.seal(JSON.parse('{ "_tag": "Bogus", "id": "m" }'))).toBeInstanceOf(TypeError);
    expect(Money.seal({ _tag: "Cash", id: "m", yen: 1 })).toEqual({
      id: "m",
      yen: 1,
      _tag: "Cash",
    });
    expect(ran).toEqual(["enum", "enum", "Cash"]);
  });

  test("a generic helper's return type holds what the variants' seals return", () => {
    const Helped = Enum.companion<Money>()
      .Cash.implSeal((c, seal) => (c.yen > 0 ? seal(c) : new RangeError("yen must be positive")))
      .implSeal(helped<Wire>())
      .build();
    const sealed = Helped.seal({ _tag: "Cash", id: "m", yen: 1 });
    expectTypeOf(sealed).toEqualTypeOf<{
      sealed: VariantOf<Money, "Cash"> | VariantOf<Money, "Card"> | RangeError;
    }>();
    expect(sealed).toEqual({ sealed: { id: "m", yen: 1, _tag: "Cash" } });
    Enum.companion<Money>()
      // @ts-expect-error `id` is a number
      .implSeal(helped<{ _tag: "Cash"; id: number; yen: number }>())
      .build();
  });

  test("returns what its function returns", () => {
    expectTypeOf(Money.seal).returns.toEqualTypeOf<
      VariantOf<Money, "Cash"> | VariantOf<Money, "Card"> | RangeError | TypeError
    >();
  });

  test("a variant's own gates do not pass through it", () => {
    ran.length = 0;
    const cash = Money.Cash.create({ id: "m", yen: 1 }) as VariantOf<Money, "Cash">;
    Money.Cash.patch(cash, (d) => {
      d.yen = 2;
    });
    expect(ran).toEqual(["Cash", "Cash"]);
  });

  test("`implCreate` registers `create`, whose payload passes the enum's seal", () => {
    ran.length = 0;
    const created = Money.create(5);
    expectTypeOf(created).toEqualTypeOf<
      VariantOf<Money, "Cash"> | VariantOf<Money, "Card"> | RangeError | TypeError
    >();
    expect(created).toEqual({ id: "m", yen: 5, _tag: "Cash" });
    expect(Money.create(0)).toBeInstanceOf(RangeError);
    expect(ran).toEqual(["enum", "Cash", "enum", "Cash"]);
  });

  test("without the enum's `implSeal`, `create` returns what the variants' seals return", () => {
    const Unchecked = Enum.companion<Money>()
      .Cash.implSeal((c, seal) => (c.yen > 0 ? seal(c) : new RangeError("yen must be positive")))
      .implCreate((yen: number) => ({ _tag: "Cash" as const, id: "m", yen }))
      .build();
    expectTypeOf(Unchecked.create(0)).toEqualTypeOf<
      VariantOf<Money, "Cash"> | VariantOf<Money, "Card"> | RangeError
    >();
    expect(Unchecked.create(0)).toBeInstanceOf(RangeError);
  });

  test("without `implCreate`, `create` is absent", () => {
    expectTypeOf(Shape).not.toHaveProperty("create");
    expect("create" in Shape).toBe(false);
  });

  test("it is synchronous", () => {
    Enum.companion<Money>()
      // @ts-expect-error a seal is synchronous
      .implSeal(async (input, seal) => seal(input))
      .build();
  });

  describe("`implCreate.noseal`", () => {
    const message = /payload from `\.implCreate\.noseal`/;
    const card = () => ({ _tag: "Card" as const, id: "c", limit: 1 });

    test("returns the variant its payload's tag names, sealed rather than as created", () => {
      const created = card();
      const Carded = Enum.companion<Money>()
        .implCreate.noseal(() => created)
        .build();
      expectTypeOf(Carded.create()).toEqualTypeOf<VariantOf<Money, "Card">>();
      expect(Carded.create()).toEqual({ id: "c", limit: 1, _tag: "Card" });
      expect(Carded.create()).not.toBe(created);
    });

    test("is the step `implCreate` is, once and after the seal", () => {
      const created = Enum.companion<Money>().implCreate.noseal(card);
      expectTypeOf(created).not.toHaveProperty("implCreate");
      expectTypeOf(created.implSeal)
        .parameter(0)
        .toEqualTypeOf<"write `implSeal` before `implCreate`">();
    });

    test("runs every seal in development, and throws where one rejects or changes the payload", () => {
      const byEnum = Enum.companion<Money>()
        .implSeal((input, seal) =>
          input._tag === "Card" ? new TypeError("no cards") : seal(input),
        )
        .implCreate.noseal(card)
        .build();
      const byVariant = Enum.companion<Money>()
        .Card.implSeal((c, seal) => seal({ ...c, limit: c.limit * 2 }))
        .implCreate.noseal(card)
        .build();
      const changedByEnum = Enum.companion<Money>()
        .implSeal((input, seal) => seal(input._tag === "Card" ? { ...input, limit: 2 } : input))
        .implCreate.noseal(card)
        .build();
      expect(() => byEnum.create()).toThrow(message);
      expect(() => byVariant.create()).toThrow(message);
      expect(() => changedByEnum.create()).toThrow(message);
    });

    test("a seal building another value on the way does not count as the payload's", () => {
      const Nested = Enum.companion<Money>()
        .Card.implSeal((c, seal) => {
          Money.Cash.create({ id: "other", yen: 1 });
          return seal(c);
        })
        .implCreate.noseal(card)
        .build();
      expect(Nested.create()).toEqual({ id: "c", limit: 1, _tag: "Card" });
    });

    test("a seal that throws leaves the next value unwatched", () => {
      // Throws before a variant's seal takes the watcher.
      const Throwing = Enum.companion<Money>()
        .implSeal((_input, seal) => seal(null as never))
        .implCreate.noseal(card)
        .build();
      expect(() => Throwing.create()).toThrow(/null/);
      expect(Money.Cash.create({ id: "x", yen: 1 })).toEqual({ id: "x", yen: 1, _tag: "Cash" });
    });

    test("takes no arguments, and returns a tagged payload", () => {
      Enum.companion<Money>()
        // @ts-expect-error `.implCreate.noseal` takes a function with no arguments
        .implCreate.noseal((limit: number) => ({ _tag: "Card" as const, id: "c", limit }))
        .build();
      Enum.companion<Money>()
        // @ts-expect-error the tag says which variant
        .implCreate.noseal(() => ({ id: "c", limit: 1 }))
        .build();
    });
  });

  test("`create` returns a tagged payload of one variant", () => {
    Enum.companion<Money>()
      // @ts-expect-error the tag says which variant
      .implCreate((yen: number) => ({ id: "m", yen }))
      .build();
  });

  test("`create` may be generic, have defaults, or be a type parameter, and returns a tagged payload", () => {
    const builder = Enum.companion<Money>();
    // @ts-expect-error `object` has no `yen`
    builder.implCreate(<F extends object>(f: F) => ({ ...f, _tag: "Cash" as const, id: "m" }));
    const Money = builder
      .implCreate(<N extends number>(yen: N) => ({ _tag: "Cash" as const, id: "m", yen }))
      .build();
    expectTypeOf(Money.create).parameters.toEqualTypeOf<[yen: number]>();
    type Single = Enum<"Single", { Only: { n: number } }>;
    const Single = Enum.companion<Single>()
      .implCreate((n = 1) => ({ _tag: "Only", n }))
      .build();
    expectTypeOf(Single.create).parameters.toEqualTypeOf<[n?: number | undefined]>();
    type Cash = { _tag: "Cash"; id: string; yen: number };
    function loose(yen: number): Cash;
    function loose<T>(value: T): T;
    function loose(value: unknown) {
      return value;
    }
    // @ts-expect-error the last overload returns its argument
    builder.implCreate(loose);
    const withCreate = <F extends (yen: number) => Cash>(create: F) =>
      builder.implCreate(create).build();
    const Custom = withCreate((yen) => ({ _tag: "Cash", id: "m", yen }));
    expectTypeOf(Custom.create).parameters.toEqualTypeOf<[yen: number]>();
    const withYen = <N extends number>(yen: N) =>
      builder.implCreate(() => ({ _tag: "Cash" as const, id: "m", yen }));
    expectTypeOf(withYen).toBeFunction();
  });

  test("`implSeal` comes before `implCreate`, each once", () => {
    Enum.companion<Money>()
      .implCreate((yen: number) => ({ _tag: "Cash" as const, id: "m", yen }))
      // @ts-expect-error write `implSeal` before `implCreate`
      .implSeal((input, seal) => seal(input))
      .build();
    const sealed = Enum.companion<Money>().implSeal((input, seal) => seal(input));
    const created = sealed.implCreate((yen: number) => ({ _tag: "Cash" as const, id: "m", yen }));
    expectTypeOf(sealed).not.toHaveProperty("implSeal");
    expectTypeOf(created).not.toHaveProperty("implCreate");
  });
});

describe("a variant's create", () => {
  type Task = Enum<"Task", { Todo: { text: string }; Done: { at: number } }, { id: string }>;
  const Task = Enum.companion<Task>()
    .Todo.implSeal((t, seal) => (t.text ? seal(t) : new RangeError("text must not be empty")))
    .Todo.implCreate((text: string) => ({ id: `t-${text}`, text }))
    .Done.implCreate.noseal(() => ({ id: "d", at: 0 }))
    .build();

  test("exists once `implCreate` registers one, and returns through the seal", () => {
    const todo = Task.Todo.create("write");
    expectTypeOf(todo).toEqualTypeOf<VariantOf<Task, "Todo"> | RangeError>();
    expect(todo).toEqual({ id: "t-write", text: "write", _tag: "Todo" });
    expect(Task.Todo.create("")).toBeInstanceOf(RangeError);
  });

  test("`noseal` returns the variant", () => {
    expectTypeOf(Task.Done.create()).toEqualTypeOf<VariantOf<Task, "Done">>();
    expect(Task.Done.create()).toEqual({ id: "d", at: 0, _tag: "Done" });
  });

  test("`noseal` runs the seal in development, and throws where it rejects the payload", () => {
    const Checked = Enum.companion<Task>()
      .Done.implSeal((d, seal) => (d.at > 0 ? seal(d) : new RangeError("at must be positive")))
      .Done.implCreate.noseal(() => ({ id: "d", at: 0 }))
      .build();
    expect(() => Checked.Done.create()).toThrow(/payload from `\.implCreate\.noseal`/);
  });

  test("its function returns the variant's payload, and `noseal`'s takes no arguments", () => {
    Enum.companion<Task>()
      // @ts-expect-error `id` is missing
      .Todo.implCreate((text: string) => ({ text }))
      .build();
    Enum.companion<Task>()
      // @ts-expect-error `.implCreate.noseal` takes a function with no arguments
      .Done.implCreate.noseal((at: number) => ({ id: "d", at }))
      .build();
  });

  test("a literal in the variant's payload keeps its type", () => {
    type Door = Enum<"Door", { Open: { width: number }; Shut: { lock: "bolt" | "chain" } }>;
    Enum.companion<Door>().Shut.implCreate(() => ({ lock: "bolt" }));
  });

  test("its function may be generic, have defaults, or be a type parameter", () => {
    const builder = Enum.companion<Task>();
    // @ts-expect-error `object` has no `text`
    builder.Todo.implCreate(<F extends object>(f: F) => ({ ...f, id: "t" }));
    const Task = builder.Todo.implCreate(<F extends { text: string }>(f: F) => ({
      ...f,
      id: "t",
    })).build();
    expectTypeOf(Task.Todo.create).parameters.toEqualTypeOf<[f: { text: string }]>();
    const Defaulted = builder.Todo.implCreate((text = "x") => ({ id: "t", text })).build();
    expectTypeOf(Defaulted.Todo.create).parameters.toEqualTypeOf<[text?: string | undefined]>();
    function loose(text: string): { id: string; text: string };
    function loose<T>(value: T): T;
    function loose(value: unknown) {
      return value;
    }
    // @ts-expect-error the last overload returns its argument
    builder.Todo.implCreate(loose);
    const withCreate = <F extends (text: string) => { id: string; text: string }>(create: F) =>
      builder.Todo.implCreate(create).build();
    const Custom = withCreate((text) => ({ id: "t", text }));
    expectTypeOf(Custom.Todo.create).parameters.toEqualTypeOf<[text: string]>();
    const withText = <T extends string>(text: T) =>
      builder.Todo.implCreate(() => ({ id: "t", text }));
    expectTypeOf(withText).toBeFunction();
  });

  test("without `implCreate`, writes the tag and passes the payload to the seal", () => {
    const Plain = Enum.companion<Task>()
      .Todo.implSeal((t, seal) => (t.text ? seal(t) : new RangeError("text must not be empty")))
      .build();
    expectTypeOf(Plain.Todo.create).returns.toEqualTypeOf<VariantOf<Task, "Todo"> | RangeError>();
    expect(Plain.Todo.create({ id: "t", text: "" })).toBeInstanceOf(RangeError);
    expect(Plain.Todo.create({ id: "t", text: "x" })).toEqual({ id: "t", text: "x", _tag: "Todo" });
  });

  test("comes after the seal, once", () => {
    const created = Enum.companion<Task>().Todo.implCreate((text: string) => ({ id: "t", text }));
    // @ts-expect-error write `implSeal` before `implCreate`
    created.Todo.implSeal((t, seal) => seal(t));
    expectTypeOf(created.Todo).not.toHaveProperty("implCreate");
  });
});

describe("the companion's options", () => {
  type Order = Enum<
    "Order",
    { Pending: { note: string }; Shipped: { note: string; shippedAt: number } },
    { id: string }
  >;

  test("a private `seal` is off the enum and every variant", () => {
    const Order = Enum.companion<Order>()
      .option<Private<"seal">>()
      .Pending.implCreate((note: string) => ({ id: "o", note }))
      .implCreate(() => ({ _tag: "Pending" as const, id: "p", note: "" }))
      .build();
    expect(Order.create()).toEqual({ id: "p", note: "", _tag: "Pending" });
    expectTypeOf(Order).not.toHaveProperty("seal");
    expectTypeOf(Order.Pending).not.toHaveProperty("seal");
    expectTypeOf(Order.Shipped).not.toHaveProperty("seal");
    expect(Order.Pending.create("n")).toEqual({ id: "o", note: "n", _tag: "Pending" });
    // `Private<"seal">` hides the seal alone: the default `create` mints the tag, and generates
    // nothing else a caller could forge.
    expect(Order.Shipped.create({ id: "s", note: "n", shippedAt: 1 })).toMatchObject({
      _tag: "Shipped",
    });
  });

  test("a private `create` is off the enum and every variant, the default or registered", () => {
    const Order = Enum.companion<Order>()
      .option<Private<"create">>()
      .Pending.implCreate((note: string) => ({ id: "o", note }))
      .implCreate(() => ({ _tag: "Pending" as const, id: "p", note: "" }))
      .build();
    expectTypeOf(Order).not.toHaveProperty("create");
    expectTypeOf(Order.Pending).not.toHaveProperty("create");
    expectTypeOf(Order.Shipped).not.toHaveProperty("create");
    expect(Order.Shipped.seal({ _tag: "Shipped", id: "s", note: "n", shippedAt: 1 })).toMatchObject(
      { _tag: "Shipped" },
    );
  });

  test("a variant's `option` takes `create` off that variant", () => {
    const Order = Enum.companion<Order>().Shipped.option<Private<"create">>().build();
    expectTypeOf(Order.Shipped).not.toHaveProperty("create");
    expect(Order.Pending.create({ id: "o", note: "n" })).toMatchObject({ _tag: "Pending" });
  });

  test("a private member is off the enum or the variant that hides it, and later steps receive it", () => {
    const Order = Enum.companion<Order>()
      .Pending.impl(() => ({ loud: (o) => o.note.toUpperCase() }))
      .Pending.option<Private<"loud">>()
      .Pending.impl(({ loud }) => ({ shouted: (o) => `${loud(o)}!` }))
      .Shipped.impl(() => ({ noted: (o) => o.note }))
      .impl(() => ({ noted: (o) => o.note }))
      .option<Private<"noted">>()
      .impl(({ noted }) => ({ quoted: (o) => `"${noted(o)}"` }))
      .build();
    const pending = Order.Pending.create({ id: "o", note: "n" });

    expectTypeOf(Order).not.toHaveProperty("noted");
    expectTypeOf(Order.Pending).not.toHaveProperty("loud");
    expectTypeOf(Order.Shipped).toHaveProperty("noted");
    expect([Order.Pending.shouted(pending), Order.quoted(pending)]).toEqual(["N!", '"n"']);
  });

  test("a private function of the enum's `implAssoc` is off the enum, and later steps receive it", () => {
    const Order = Enum.companion<Order>()
      .implAssoc(() => ({ first: () => 1 }))
      .option<Private<"first">>()
      .option<Private<"create">>()
      .implAssoc(({ first }) => ({ second: () => first() + 1 }))
      .build();

    expectTypeOf(Order).not.toHaveProperty("first");
    expect(Order.second()).toBe(2);
  });

  test("an option on the enum keeps what the steps before it registered", () => {
    // The variant whose steps came last stays open.
    Enum.companion<Order>()
      .Pending.impl(() => ({ loud: (o) => o.note.toUpperCase() }))
      .option<Private<"seal">>()
      .Pending.impl(() => ({ quiet: (o) => o.note.toLowerCase() }));
    const registered = Enum.companion<Order>()
      .implSeal((o, seal) => (o.id === "" ? undefined : seal(o)))
      .implCreate((note: string) => ({ _tag: "Pending" as const, id: "o", note }))
      .option<Unpatchable<"id">>();
    const Kept = registered.build();
    const late = registered.impl(() => ({ named: (o) => o.id })).option<Private<"seal">>();

    expectTypeOf(Kept.create).parameters.toEqualTypeOf<[note: string]>();
    expectTypeOf(Kept.create("n")).toEqualTypeOf<Order | undefined>();
    expectTypeOf(late).not.toHaveProperty("implSeal");
    expectTypeOf(late).not.toHaveProperty("Pending");
  });

  test("a trait's member cannot be private, on the enum or on a variant", () => {
    type Named = Trait<"HiddenNamed", { id: string }, { label: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Whole = Enum<"HiddenWhole", { A: { n: number }; B: { m: number } }, Named>;
    type Part = Enum<"HiddenPart", { A: { n: number } & Named; B: { m: number } }>;
    const whole = Enum.companion<Whole>().implTrait(Named, () => ({ label: (s) => s.id }));
    // @ts-expect-error `dyn` still reaches it
    whole.option<Private<"label">>();
    const part = Enum.companion<Part>().A.implTrait(Named, () => ({ label: (s) => s.id }));
    // @ts-expect-error the same on a variant
    part.A.option<Private<"label">>();
  });

  test("a private name that the enum, or the variant, did not register is rejected", () => {
    const noted = Enum.companion<Order>().Pending.impl(() => ({ noted: (o) => o.note }));
    // @ts-expect-error `Pending` registered it, not the enum
    noted.option<Private<"noted">>();
    // @ts-expect-error nor `Shipped`
    noted.Shipped.option<Private<"noted">>();
  });

  test("`Unpatchable` takes a key off every variant that holds it", () => {
    const Order = Enum.companion<Order>().option<Unpatchable<"id" | "shippedAt">>().build();
    const shipped = Order.Shipped.create({ id: "o", note: "n", shippedAt: 1 });
    Order.Pending.patch(Order.Pending.create({ id: "o", note: "n" }), (d) => {
      // @ts-expect-error `id` is unpatchable
      d.id = "x";
    });
    Order.Shipped.patch(shipped, (d) => {
      // @ts-expect-error same, for a key one variant holds
      d.shippedAt = 2;
    });
    expect(
      Order.Shipped.patch(shipped, (d) => {
        d.note = "m";
      }),
    ).toEqual({
      id: "o",
      note: "m",
      shippedAt: 1,
      _tag: "Shipped",
    });
  });

  test("a variant's `option` takes a key off that variant, on top of the enum's", () => {
    const Order = Enum.companion<Order>()
      .option<Unpatchable<"id">>()
      .Shipped.option<Unpatchable<"note">>()
      .Shipped.option<Unpatchable<"shippedAt">>()
      .Shipped.impl(({ patch }) => ({
        reset: (o) =>
          patch(o, (d) => {
            // @ts-expect-error `id` is unpatchable on every variant
            d.id = "";
            // @ts-expect-error and `note` on `Shipped`
            d.note = "";
          }),
      }))
      .build();
    const pending = Order.Pending.create({ id: "o", note: "n" });
    const shipped = Order.Shipped.create({ id: "o", note: "n", shippedAt: 1 });
    expect(
      Order.Pending.patch(pending, (d) => {
        d.note = "m";
      }),
    ).toEqual({
      id: "o",
      note: "m",
      _tag: "Pending",
    });
    Order.Shipped.patch(shipped, (d) => {
      // @ts-expect-error `note` is unpatchable on `Shipped`
      d.note = "m";
      // @ts-expect-error and so is the key of its second `option`
      d.shippedAt = 2;
    });
    Order.Shipped.patch(shipped, (d) => {
      // @ts-expect-error and `id` on every variant
      d.id = "x";
    });
  });

  test("a key no variant holds, a key of another variant, and a private `seal` per variant are rejected", () => {
    const b = Enum.companion<Order>();
    // @ts-expect-error no variant holds `idd`
    b.option<Unpatchable<"idd">>();
    // @ts-expect-error `Pending` holds no `shippedAt`
    b.Pending.option<Unpatchable<"shippedAt">>();
    // @ts-expect-error `Order.seal` reaches every variant, so only the enum hides it
    b.Pending.option<Private<"seal">>();
  });

  test("an option leaves every step available, and a variant may be named `option`", () => {
    type Toggle = Enum<"Toggle", { option: { on: boolean }; Off: { at: number } }>;
    const Toggle = Enum.companion<Toggle>()
      .option<Unpatchable<"at">>()
      .option.option<Private<"create">>()
      .option.implSeal((value, seal) => (value.on ? seal(value) : undefined))
      .implSeal((value, seal) => ({ sealed: seal(value) }))
      .build();

    expect(Toggle.seal({ _tag: "option", on: true })).toEqual({
      sealed: { _tag: "option", on: true },
    });
    expect(Toggle.seal({ _tag: "option", on: false })).toEqual({ sealed: undefined });
    expectTypeOf(Toggle.option).not.toHaveProperty("create");
    expect(Toggle.Off.create({ at: 1 })).toEqual({ _tag: "Off", at: 1 });
  });
});

describe("build", () => {
  test("closes the chain: the companion has no step left", () => {
    // Type alone: the proxy reads any other key as a variant.
    for (const step of ["impl", "implTrait", "implAssoc", "build"] as const)
      expectTypeOf(Shape).not.toHaveProperty(step);
    expectTypeOf(Shape.Square).not.toHaveProperty("implSeal");
    expectTypeOf(Shape.Circle).not.toHaveProperty("impl");
    expectTypeOf(Shape.Circle).not.toHaveProperty("implAssoc");
  });

  test("a builder holds the steps alone", () => {
    const varied = Enum.companion<Shape>().Circle.impl(() => ({ diameter: (c) => c.r * 2 }));
    const builder = varied.impl(() => ({ sides: (s) => (s._tag === "Circle" ? 0 : 4) }));
    expectTypeOf(varied.Circle).not.toHaveProperty("diameter");
    expectTypeOf(builder).not.toHaveProperty("sides");
    for (const name of ["sides", "seal", "match", Tag]) expect(name in builder).toBe(false);
  });

  test("a builder used as the companion says to call `.build()`", () => {
    const builder = Enum.companion<Shape>();
    expectTypeOf(builder.seal).toEqualTypeOf<CallBuildFirst>();
    expectTypeOf(builder.match).toEqualTypeOf<CallBuildFirst>();
    expectTypeOf(builder.Circle.seal).toEqualTypeOf<CallBuildFirst>();
    expectTypeOf(builder.Circle.patch).toEqualTypeOf<CallBuildFirst>();
  });

  describe("a step keeps what the steps before it registered", () => {
    type Named = Trait<"Named", { id: string }, { named: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Coin = Enum<"Coin", { Heads: { n: number }; Tails: { n: number } }, Named>;

    test("`impl` and `implTrait` take the enum's gates off", () => {
      const implemented = Enum.companion<Coin>().impl(() => ({ double: (c) => c.n * 2 }));
      const traited = Enum.companion<Coin>().implTrait(Named, () => ({ named: (c) => c.id }));
      for (const gate of ["implSeal", "implCreate"] as const) {
        expectTypeOf(implemented).not.toHaveProperty(gate);
        expectTypeOf(traited).not.toHaveProperty(gate);
      }
    });

    test("the enum's seal and `create`, through `impl` and `implTrait`", () => {
      const gated = Enum.companion<Coin>()
        .implSeal((input, seal) => (input._tag === "Heads" ? seal(input) : new TypeError("tag")))
        .implCreate(() => ({ _tag: "Tails" as const, id: "t", n: 0 }));
      const traits = gated.implTrait(Named, () => ({ named: (c) => c.id }));
      const members = traits.impl(() => ({ double: (c) => c.n * 2 })).build();
      for (const Coin of [members, traits.build()]) {
        expect(Coin.seal({ _tag: "Tails", id: "t", n: 0 })).toBeInstanceOf(TypeError);
        expect(Coin.create()).toBeInstanceOf(TypeError);
      }
    });

    test("a variant's seal, through another variant's step", () => {
      const Coin = Enum.companion<Coin>()
        .Heads.implSeal((p, seal) => (p.id ? seal(p) : new RangeError("id must not be empty")))
        .Tails.impl(() => ({ flipped: (t) => t.n }))
        .implTrait(Named, () => ({ named: (c) => c.id }))
        .build();
      expect(Coin.Heads.create({ id: "", n: 1 })).toBeInstanceOf(RangeError);
    });

    test("a trait, through a second `implTrait`, on the union and on a variant", () => {
      type Counted = Trait<"Counted", { n: number }, { counted: (self: Self) => number }>;
      const Counted = Trait.companion<Counted>().build();
      type Both = Enum<
        "Both",
        { One: Record<never, never>; Two: Record<never, never> },
        Named & Counted
      >;
      const Both = Enum.companion<Both>()
        .implTrait(Named, () => ({ named: (b) => b.id }))
        .implTrait(Counted, () => ({ counted: (b) => b.n }))
        .build();
      const one = Both.One.create({ id: "o", n: 1 });
      expect([Both.dyn<Named>(one).named(), Both.dyn<Counted>(one).counted()]).toEqual(["o", 1]);

      type Each = Enum<"Each", { One: Named & Counted; Two: { s: string } }>;
      const Each = Enum.companion<Each>()
        .One.implTrait(Named, () => ({ named: (o) => o.id }))
        .One.implTrait(Counted, () => ({ counted: (o) => o.n }))
        .build();
      const each = Each.One.create({ id: "e", n: 2 });
      expect([Each.One.dyn<Named>(each).named(), Each.One.dyn<Counted>(each).counted()]).toEqual([
        "e",
        2,
      ]);
    });

    test("the members, through the union's and a variant's", () => {
      const Coin = Enum.companion<Coin>()
        .Heads.impl(() => ({ heads: (h) => h.n }))
        .implTrait(Named, () => ({ named: (c) => c.id }))
        .impl(() => ({ double: (c) => c.n * 2 }))
        .build();
      const heads = Coin.Heads.create({ id: "h", n: 2 });
      expect([Coin.named(heads), Coin.double(heads), Coin.Heads.heads(heads)]).toEqual(["h", 4, 2]);
      expect(Coin.dyn<Named>(heads).named()).toBe("h");
      // The variant declares no trait of its own, so it holds no `dyn`.
      expectTypeOf(Coin.Heads).not.toHaveProperty("dyn");
      expect("dyn" in Coin.Heads).toBe(false);
    });
  });

  test("a union member may take a step's name", () => {
    const Stepped = Enum.companion<Shape>()
      .impl(() => ({ impl: (s) => s._tag, build: (s) => s._tag }))
      .build();
    expect([Stepped.impl(CIRCLE), Stepped.build(SQUARE)]).toEqual(["Circle", "Square"]);
  });
});

describe("the order of the steps", () => {
  // The enum's seal hands the payload to the variants' seals, so its type follows theirs.
  test("the variants' steps come first, and an enum's step takes them off", () => {
    const unioned = Enum.companion<Shape>().impl(() => ({
      sides: (s) => (s._tag === "Circle" ? 0 : 4),
    }));
    const sealed = Enum.companion<Shape>().implSeal((s, seal) => seal(s));
    expectTypeOf(unioned).not.toHaveProperty("Circle");
    expectTypeOf(sealed).not.toHaveProperty("Square");
  });

  test("a step that returns no member takes no name", () => {
    const Empty = Enum.companion<Shape>()
      .Circle.impl(() => ({}))
      .Circle.implAssoc(() => ({}))
      .Circle.impl(() => ({ area: (c) => c.r }))
      .impl(() => ({}))
      .implAssoc(() => ({}))
      .impl(() => ({ tag: (s) => s._tag }))
      .build();
    const circle = Empty.Circle.create({ r: 2 });

    expect([Empty.Circle.area(circle), Empty.tag(circle)]).toEqual([2, "Circle"]);
  });

  test("a trait's step receives a member that `Private` hides from the enum", () => {
    type Named = Trait<"PrivateNamed", { id: string }, { named: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Slot = Enum<"PrivateSlot", { A: { n: number }; B: { n: number } }, Named>;
    const Slot = Enum.companion<Slot>()
      .implAssoc(({ seal }) => ({ made: (id: string) => seal({ _tag: "A", id, n: 1 }) }))
      .option<Private<"made">>()
      .implTrait(Named, ({ made }) => ({ named: (s) => made(s.id).id }))
      .build();

    expectTypeOf(Slot).not.toHaveProperty("made");
    expect(Slot.named(Slot.B.create({ id: "b", n: 1 }))).toBe("b");
  });

  test("a variant named `dyn` keeps its frame beside the enum's `dyn`", () => {
    type Named = Trait<"DynNamed", { id: string }, { named: (self: Self) => string }>;
    const Named = Trait.companion<Named>().build();
    type Slot = Enum<"DynSlot", { dyn: { n: number }; Other: { n: number } }, Named>;
    const Slot = Enum.companion<Slot>()
      .implTrait(Named, () => ({ named: (s) => s.id }))
      .build();

    const slot = Slot.dyn.create({ id: "a", n: 1 });
    expect(Slot.dyn<Named>(slot).named()).toBe("a");
  });

  test("a step's function receives the members registered before it, the union's or the variant's", () => {
    type Labelled = Trait<"PriorLabelled", { at: number }, { label: (self: Self) => string }>;
    const Labelled = Trait.companion<Labelled>().build();
    type Solid = Trait<"PriorSolid", { firm: boolean }, { solid: (self: Self) => string }>;
    const Solid = Trait.companion<Solid>().build();
    type Tile = Enum<"PriorTile", { Floor: { wet: boolean }; Wall: Solid }, Labelled>;
    const Tile = Enum.companion<Tile>()
      .Wall.implAssoc(({ create }) => ({ put: (at: number) => create({ at, firm: true }) }))
      .Wall.impl(({ put }) => ({ moved: (w, by: number) => put(w.at + by) }))
      .Wall.implTrait(Solid, ({ moved }) => ({ solid: (w) => `solid${moved(w, 1).at}` }))
      .Wall.impl(({ moved, solid }) => ({ far: (w) => solid(moved(10)(w)) }))
      .implAssoc(({ seal }) => ({ dry: (at: number) => seal({ _tag: "Floor", wet: false, at }) }))
      .impl(({ dry }) => ({ under: (t) => dry(t.at - 1) }))
      .implTrait(Labelled, ({ under }) => ({ label: (t) => `over ${under(t).at}` }))
      .impl(({ label, under }) => ({ deep: (t, end: string) => label(under(t)) + end }))
      .implAssoc(({ deep, dry }) => ({ sunk: (at: number) => deep("!")(dry(at)) }))
      .build();
    const wall = Tile.Wall.put(2);

    expectTypeOf(wall).toEqualTypeOf<VariantOf<Tile, "Wall">>();
    expectTypeOf(Tile.sunk).toEqualTypeOf<(at: number) => string>();
    expect([Tile.Wall.far(wall), Tile.deep(wall, "?"), Tile.sunk(9)]).toEqual([
      "solid13",
      "over 0?",
      "over 7!",
    ]);
    expect([Tile.dyn<Labelled>(wall).label(), Tile.Wall.dyn<Solid>(wall).solid()]).toEqual([
      "over 1",
      "solid3",
    ]);

    Enum.companion<Shape>()
      .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
      // @ts-expect-error a variant's member is not the union's
      .impl(({ diameter }) => ({ wide: () => diameter }));
    Enum.companion<Shape>()
      .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
      // @ts-expect-error a member of another variant
      .Square.impl(({ diameter }) => ({ wide: () => diameter }));
  });

  test("a variant's steps follow `Val`'s order, its seal and `create` once", () => {
    const sealed = Enum.companion<Shape>().Circle.implSeal((c, seal) => seal(c));
    expectTypeOf(sealed.Circle).not.toHaveProperty("implSeal");
    const implemented = sealed.Circle.impl(() => ({ diameter: (c) => c.r * 2 }));
    expectTypeOf(implemented.Circle).not.toHaveProperty("implCreate");
    // Another variant's steps stay open.
    expectTypeOf(implemented.Square).toHaveProperty("implSeal");
  });

  test("a variant's steps are written together: another variant's step removes them", () => {
    const squared = Enum.companion<Shape>()
      .Circle.implSeal((c, seal) => seal(c))
      .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
      .Square.impl(() => ({ perimeter: (s) => s.side * 4 }));
    expectTypeOf(squared).not.toHaveProperty("Circle");
    expect(
      squared.Square.implAssoc(() => ({ unit: () => 1 }))
        .build()
        .Square.unit(),
    ).toBe(1);

    const unsealed = Enum.companion<Shape>()
      .Circle.implCreate.noseal(() => ({ r: 1 }))
      .Circle.impl(() => ({ diameter: (c) => c.r * 2 }))
      .build();
    expect(unsealed.Circle.diameter(unsealed.Circle.create())).toBe(2);
  });

  test("whichever step a variant took, another variant's step removes it", () => {
    type Round = Trait<"Round", { r: number }, { area: (self: Self) => number }>;
    const Round = Trait.companion<Round>().build();
    type Disc = Enum<"Disc", { Circle: Round; Square: { side: number } }>;
    const start = () => Enum.companion<Disc>();
    const sealed = start().Circle.implSeal((c, seal) => seal(c));
    const created = start().Circle.implCreate((r: number) => ({ r }));
    const implemented = start().Circle.impl(() => ({ d: (c) => c.r * 2 }));
    const traited = start().Circle.implTrait(Round, () => ({ area: (c) => c.r * c.r }));
    const associated = start().Circle.implAssoc(() => ({ unit: () => 1 }));
    const square = { perimeter: (s: VariantOf<Disc, "Square">) => s.side * 4 };

    expectTypeOf(sealed.Square.impl(() => square)).not.toHaveProperty("Circle");
    expectTypeOf(created.Square.impl(() => square)).not.toHaveProperty("Circle");
    expectTypeOf(implemented.Square.impl(() => square)).not.toHaveProperty("Circle");
    expectTypeOf(traited.Square.impl(() => square)).not.toHaveProperty("Circle");
    expectTypeOf(associated.Square.impl(() => square)).not.toHaveProperty("Circle");
  });

  test("`impl` takes the members: `.build()` closes the chain, not `.impl()`", () => {
    // Never called: the empty call would throw before the type is the point.
    const bare = () => {
      // @ts-expect-error Expected 1 arguments, but got 0
      Enum.companion<Shape>().impl().build();
      // @ts-expect-error the same for a variant
      Enum.companion<Shape>().Circle.impl().build();
    };
    expectTypeOf(bare).toBeFunction();
  });

  test("a member calling a sibling names the companion and annotates its return", () => {
    const Sized = Enum.companion<Shape>()
      .impl(() => ({
        area: (s): number =>
          Sized.match(s, { Circle: (c) => c.r * c.r * 3, Square: (q) => q.side ** 2 }),
        twice: (s): number => Sized.area(s) * 2,
      }))
      .build();

    expect(Sized.twice(Sized.Square.create({ side: 3 }))).toBe(18);
  });
});

describe("data-first and data-last", () => {
  const pipe = <A, B>(a: A, f: (a: A) => B): B => f(a);
  const Sized = Enum.companion<Shape>()
    .Circle.impl(() => ({ grown: (c, by: number) => c.r + by }))
    .impl(() => ({ sides: (s, round: number) => (s._tag === "Circle" ? round : 4) }))
    .build();

  test("a union member takes the value first, or last", () => {
    expectTypeOf(Sized.sides(0)).toEqualTypeOf<(self: Shape) => number>();
    expect([Sized.sides(CIRCLE, 7), Sized.sides(7)(CIRCLE)]).toEqual([7, 7]);
  });

  test("so do a variant's member and `patch`", () => {
    type Circle = VariantOf<Shape, "Circle">;
    expectTypeOf(Sized.Circle.grown(1)).toEqualTypeOf<(self: Circle) => number>();
    expectTypeOf(
      Sized.Circle.patch((d) => {
        d.r = 5;
      }),
    ).toEqualTypeOf<(self: Circle) => Circle>();
    expect([
      Sized.Circle.grown(1)(CIRCLE),
      Sized.Circle.patch((d) => {
        d.r = 5;
      })(CIRCLE),
    ]).toEqual([3, { r: 5, _tag: "Circle" }]);
  });

  test("`match` takes the handlers alone, narrowing each one and exhaustive", () => {
    const side = pipe(
      SQUARE as Shape,
      Shape.match({
        Circle: (c) => {
          expectTypeOf(c).toEqualTypeOf<VariantOf<Shape, "Circle">>();
          return c.r;
        },
        Square: (s) => s.side,
      }),
    );
    expectTypeOf(side).toEqualTypeOf<number>();
    expect(side).toBe(3);
    // @ts-expect-error Property 'Square' is missing
    Shape.match({ Circle: (c) => c.r });
    Shape.match({
      Circle: (c) => c.r,
      Square: (s) => s.side,
      // @ts-expect-error this enum has no such variant
      Triangle: () => 0,
    });
    const size = Shape.match({ Circle: (c) => c.r, _: (rest) => `${rest.side}` });
    expectTypeOf(size).toEqualTypeOf<(value: Shape) => number | string>();
    expect([size(CIRCLE), size(SQUARE)]).toEqual([2, "3"]);
  });

  test("so does `[Tag].match`", () => {
    const sides = Shape[Tag].match({ Circle: () => 0, Square: () => 4 });
    expectTypeOf(sides).toEqualTypeOf<(tag: "Circle" | "Square") => number>();
    expect(sides("Square")).toBe(4);
    Shape[Tag].match({
      Circle: () => 0,
      Square: () => 4,
      // @ts-expect-error the enum has no such variant
      Triangle: () => 3,
    });
    const round = Shape[Tag].match({ Circle: () => 0, _: () => "no" });
    expectTypeOf(round).toEqualTypeOf<(tag: "Circle" | "Square") => number | string>();
    expect(round("Square")).toBe("no");
  });

  test("a member whose arguments can be left out is rejected", () => {
    Enum.companion<Shape>()
      .impl(() => ({
        // @ts-expect-error a parameter that can be left out
        sides: (s: Shape, round?: number) => (s._tag === "Circle" ? (round ?? 0) : 4),
      }))
      .build();
    Enum.companion<Shape>()
      .Circle.impl(() => ({
        // @ts-expect-error a parameter that can be left out
        grown: (c: VariantOf<Shape, "Circle">, by?: number) => c.r + (by ?? 0),
      }))
      .build();
    expect(() =>
      Enum.companion<Shape>()
        .impl(() => ({
          // @ts-expect-error the first parameter must be the Val
          sides: () => 4,
        }))
        .build(),
    ).toThrow(/first parameter/);
    expect(() =>
      Enum.companion<Shape>()
        .Circle.impl(() => ({
          // @ts-expect-error the first parameter must be the Val
          unit: () => 1,
        }))
        .build(),
    ).toThrow(/first parameter/);
  });

  test("a member hiding a default parameter throws in development, on the union or on a variant", () => {
    // oxlint-disable-next-line typescript/no-useless-default-assignment -- the annotation hides it on purpose
    const scaled: (s: Shape, by: number) => Shape = (s, by = 2) => (by ? s : s);
    expect(() =>
      Enum.companion<Shape>()
        .impl(() => ({ scaled }))
        .build(),
    ).toThrow(/default or a rest parameter/);
    expect(() =>
      Enum.companion<Shape>()
        .Circle.impl(() => ({ scaled }))
        .build(),
    ).toThrow(/default or a rest parameter/);
  });
});

// Both read any other key as a variant.
describe("the builder and the companion are proxies", () => {
  test.each([
    ["the builder", Enum.companion<Shape>()],
    ["the companion", Shape],
  ])("on %s, a symbol is undefined, and `then` is not a function", async (_, proxy) => {
    const read = proxy as unknown as Record<PropertyKey, unknown>;
    expect(read[Symbol.iterator]).toBeUndefined();
    expect(await Promise.resolve(proxy)).toBe(proxy);
  });
});
