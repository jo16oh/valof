import type { StandardSchemaV1 } from "@standard-schema/spec";
import { type } from "arktype";
import { describe, expect, expectTypeOf, test } from "vite-plus/test";

import {
  Enum,
  Val,
  schema,
  toSchema,
  type PayloadOf,
  type Private,
  type Rec,
  type SchemaIssue,
  type SchemaResult,
  type SeedOf,
  type Self,
  type Trait,
  type VariantOf,
} from "./index.ts";
import type { StandardSchema } from "./schema.ts";

const Name = type({ name: "string.trim", tags: "string[]", address: { city: "string" } });
type User = Val<"User", typeof Name.infer>;
const User = Val.companion<User>().use(schema(Name)).build();

const INPUT = { name: "alice", tags: ["a"], address: { city: "Tokyo" } };
const PADDED = { ...INPUT, name: " alice " };

type Outcome<T> = { ok: true; value: T } | { ok: false; issues: readonly SchemaIssue[] };
const toOutcome = <T>(result: SchemaResult<T>): Outcome<T> =>
  result.issues ? { ok: false, issues: result.issues } : { ok: true, value: result.value };

class Result<T> {
  readonly result: SchemaResult<T>;
  constructor(result: SchemaResult<T>) {
    this.result = result;
  }
}

/** A schema that hands back `output` for any input. */
const outputs = <T>(output: unknown): StandardSchema<T, T> => ({
  "~standard": { version: 1, vendor: "test", validate: () => ({ value: output }) },
});

describe("schema's seal", () => {
  test("seals an input the schema returns unchanged", () => {
    const sealed = User.seal(INPUT);

    expect(sealed).toEqual({ value: INPUT });
    expectTypeOf(sealed).toEqualTypeOf<SchemaResult<User>>();
    expectTypeOf(User.seal).parameter(0).toEqualTypeOf<SeedOf<User>>();
  });

  test.each([
    ["changes a value", { name: " alice " }],
    ["drops a key", { name: "alice", extra: 1 }],
  ])("reports an issue where the schema %s", (_, input) => {
    const Strict = type({ "+": "delete", name: "string.trim" });
    type Named = Val<"Named", typeof Strict.infer>;
    const Named = Val.companion<Named>().use(schema(Strict)).build();

    expect(Named.seal(input)).toEqual({ issues: [{ message: "the schema changes this value" }] });
  });

  test("reports an issue where the schema adds a key", () => {
    const Adding = Val.companion<User>()
      .use(schema(outputs<typeof INPUT>({ ...INPUT, extra: 1 })))
      .build();

    expect(Adding.seal(INPUT).issues).toHaveLength(1);
  });

  test("copies the input, not the schema's output", () => {
    const input = structuredClone(INPUT);
    const Cloning = Val.companion<User>()
      .use(schema(outputs<typeof INPUT>(structuredClone(INPUT))))
      .build();
    const sealed = Cloning.seal(input);

    expect(sealed.issues === undefined && sealed.value).not.toBe(input);
    expect(sealed.issues === undefined && Object.isFrozen(sealed.value)).toBe(true);
    expect(Object.isFrozen(input)).toBe(false);
    const adopted = Cloning.seal.nocopy(input);
    expect(adopted.issues === undefined && adopted.value).toBe(input);
  });

  test("returns the schema's issues, with no value, as `fromRaw` does", () => {
    const invalid = { ...INPUT, name: 1 as never };

    for (const result of [User.seal(invalid), User.fromRaw(invalid)]) {
      expect(result.issues?.map((issue) => issue.path)).toEqual([["name"]]);
      expect(Object.keys(result)).toEqual(["issues"]);
    }
  });

  test("`patch` goes through the schema and shares the untouched subtrees", () => {
    const user = Val.of<User>(INPUT);
    const patched = User.patch(user, (draft) => {
      draft.name = "bob";
    });

    expect(patched.issues === undefined && patched.value.address).toBe(user.address);
    expect(
      User.patch(user, (draft) => {
        draft.name = " bob ";
      }).issues,
    ).toHaveLength(1);
    expectTypeOf(patched).toEqualTypeOf<SchemaResult<User>>();
  });

  test("`implCreate` goes through the schema", () => {
    const Made = Val.companion<User>()
      .use(schema(Name))
      .implCreate((name: string) => ({ ...INPUT, name }))
      .build();

    expect(Made.create(" x ").issues).toHaveLength(1);
    expectTypeOf(Made.create("x")).toEqualTypeOf<SchemaResult<User>>();
    expectTypeOf(Made.fromRaw).returns.toEqualTypeOf<SchemaResult<User>>();
  });

  test("keeps `fromRaw` across an `implCreate` that takes a generic function", () => {
    const made = <F extends (name: string) => SeedOf<User>>(create: F) =>
      Val.companion<User>().use(schema(Name)).implCreate(create).build();

    expect(made((name) => ({ ...INPUT, name })).fromRaw(PADDED)).toEqual({ value: INPUT });
  });

  test("keeps `fromRaw` across `implCreate.noseal`", () => {
    const Made = Val.companion<User>()
      .use(schema(Name))
      .implCreate.noseal(() => INPUT)
      .build();

    expect(Made.fromRaw(PADDED)).toEqual({ value: INPUT });
  });

  test.each([
    ["a promise", async () => ({ value: "x" })],
    // oxlint-disable-next-line unicorn/no-thenable -- a promise of another implementation
    ["a thenable", () => ({ then: () => undefined })],
  ])("throws where the schema returns %s", (_, validate) => {
    const Async: StandardSchema<string, string> = {
      "~standard": { version: 1, vendor: "test", validate: validate as never },
    };
    type Id = Val<"AsyncId", string>;
    const Id = Val.companion<Id>().use(schema(Async)).build();

    expect(() => Id.seal("x")).toThrow(new TypeError("the schema must be synchronous"));
    expect(() => Id.fromRaw("x")).toThrow(new TypeError("the schema must be synchronous"));
  });

  test("takes a result whose `then` is not a function", () => {
    const Sync: StandardSchema<string, string> = {
      "~standard": {
        version: 1,
        vendor: "test",
        // oxlint-disable-next-line unicorn/no-thenable -- the case under test
        validate: (value) => ({ value, then: undefined }),
      },
    };
    type Id = Val<"SyncId", string>;
    const Id = Val.companion<Id>().use(schema(Sync)).build();

    expect(Id.seal("x")).toEqual({ value: "x" });
    expect(Id.fromRaw("x")).toEqual({ value: "x" });
  });
});

describe("schema's fromRaw", () => {
  test("seals the schema's output", () => {
    const made = User.fromRaw(PADDED);

    expect(made).toEqual({ value: INPUT });
    expectTypeOf(made).toEqualTypeOf<SchemaResult<User>>();
    expectTypeOf(User.fromRaw).parameter(0).toEqualTypeOf<typeof Name.inferIn>();
    expectTypeOf(User.fromRaw.nocopy).parameter(0).toEqualTypeOf<typeof Name.inferIn>();
  });

  test("does not check the output again", () => {
    type Count = Val<"Count", number>;
    const Count = Val.companion<Count>()
      .use(schema(outputs<number>("not a number")))
      .build();

    expect(Count.fromRaw(1)).toEqual({ value: "not a number" });
  });

  test("copies on `fromRaw`, and adopts on `fromRaw.nocopy`", () => {
    const output = structuredClone(INPUT);
    const Fixed = Val.companion<User>()
      .use(schema(outputs<typeof INPUT>(output)))
      .build();

    const adopted = Fixed.fromRaw.nocopy(output);
    expect(adopted.issues === undefined && adopted.value).toBe(output);

    const other = structuredClone(INPUT);
    const Other = Val.companion<User>()
      .use(schema(outputs<typeof INPUT>(other)))
      .build();
    const copied = Other.fromRaw(other);
    expect(copied.issues === undefined && copied.value).not.toBe(other);
    expect(copied.issues === undefined && Object.isFrozen(copied.value)).toBe(true);
    expect(Object.isFrozen(other)).toBe(false);
  });

  test("goes through the second argument", () => {
    const Converted = Val.companion<User>().use(schema(Name, toOutcome)).build();

    expect(Converted.fromRaw(PADDED)).toEqual({ ok: true, value: INPUT });
    expect(Converted.seal(PADDED)).toMatchObject({ ok: false });
    expect(Converted.fromRaw({ ...PADDED, name: 1 as never })).toMatchObject({ ok: false });
    expectTypeOf(Converted.fromRaw(PADDED)).toEqualTypeOf<Outcome<User>>();
    expectTypeOf(Converted.fromRaw.nocopy(PADDED)).toEqualTypeOf<Outcome<User>>();
    expectTypeOf(Converted.seal(INPUT)).toEqualTypeOf<Outcome<User>>();
  });

  test("keeps the type of a class and of a conversion written in place", () => {
    const Classed = Val.companion<User>()
      .use(schema(Name, <T>(result: SchemaResult<T>) => new Result(result)))
      .build();
    const Loose = Val.companion<User>()
      .use(schema(Name, (result) => (result.issues ? undefined : result.value)))
      .build();

    expectTypeOf(Classed.seal(INPUT)).toEqualTypeOf<Result<User>>();
    expectTypeOf(Classed.fromRaw(INPUT)).toEqualTypeOf<Result<User>>();
    expectTypeOf(Loose.fromRaw(INPUT)).toEqualTypeOf<User | undefined>();
  });

  test("is hidden by `Private` apart from `seal`", () => {
    const Raw = Val.companion<User>().option<Private<"seal">>().use(schema(Name)).build();
    const Sealed = Val.companion<User>().option<Private<"fromRaw">>().use(schema(Name)).build();

    expectTypeOf(Raw).not.toHaveProperty("seal");
    expect(Raw.fromRaw(PADDED)).toEqual({ value: INPUT });
    expectTypeOf(Sealed).not.toHaveProperty("fromRaw");
    expect(Sealed.seal(INPUT)).toEqual({ value: INPUT });
  });

  test("reaches a later step, inside a plugin and where `Private` hides it", () => {
    const Hidden = Val.companion<User>()
      .option<Private<"fromRaw">>()
      .use(schema(Name))
      .implAssoc(({ fromRaw }) => ({ read: (text: string) => fromRaw(JSON.parse(text)) }))
      .build();

    const Nested = Val.companion<User>()
      .use((b) =>
        b
          .use(schema(Name))
          .implAssoc(({ fromRaw }) => ({ read: (x: string) => fromRaw(JSON.parse(x)) })),
      )
      .build();

    expect(Hidden.read(JSON.stringify(PADDED))).toEqual({ value: INPUT });
    expect(Nested.read(JSON.stringify(PADDED))).toEqual({ value: INPUT });
  });

  test("cannot be taken by a member", () => {
    Val.companion<User>()
      .use(schema(Name))
      // @ts-expect-error -- the name is taken
      .implAssoc(() => ({ fromRaw: () => 0 }));
  });
});

describe("use with a schema that does not fit", () => {
  test("is a type error", () => {
    type Count = Val<"Count", number>;
    // @ts-expect-error -- the input does not take the payload, though the output fits
    Val.companion<Count>().use(schema(type("string.numeric.parse")));
    // @ts-expect-error -- the same with a second argument
    Val.companion<Count>().use(schema(type("string.numeric.parse"), toOutcome));
    // @ts-expect-error -- the output is not the payload
    Val.companion<Count>().use(schema(type("string | number").pipe(String)));
    const untyped = {
      "~standard": { version: 1 as const, vendor: "test", validate: () => ({ value: 1 }) },
    };
    // @ts-expect-error -- the schema declares no type
    Val.companion<User>().use(schema(untyped));
    // @ts-expect-error -- a seal is synchronous
    Val.companion<User>().use(schema(Name, async (result) => result));
    Val.companion<User>()
      .implSeal((_payload, sealed) => sealed())
      // @ts-expect-error -- the seal is taken
      .use(schema(Name));
    Val.companion<User>()
      .use(schema(Name))
      // @ts-expect-error -- the seal is taken
      .implSeal((_payload, sealed) => sealed());
    Val.companion<User>()
      .implCreate(() => INPUT)
      // @ts-expect-error -- `use` goes before `implCreate`
      .use(schema(Name));
  });
});

describe("a payload the schema's input takes", () => {
  test("may have readonly arrays, though a schema declares mutable ones", () => {
    type Written = Val<
      "Written",
      { name: string; tags: readonly string[]; address: { readonly city: string } }
    >;
    const Written = Val.companion<Written>().use(schema(Name)).build();
    type Pair = Val<"Pair", { at: readonly [number, readonly string[]] }>;
    const Pair = Val.companion<Pair>()
      .use(schema(type({ at: ["number", "string[]"] })))
      .build();

    type Rows = Val<"Rows", { rows: readonly { readonly tags: readonly string[] }[] }>;
    const Rows = Val.companion<Rows>()
      .use(schema(type({ rows: type({ tags: "string[]" }).array() })))
      .build();

    expectTypeOf(Written.seal(INPUT)).toEqualTypeOf<SchemaResult<Written>>();
    expectTypeOf(Rows.seal({ rows: [{ tags: ["a"] }] })).toEqualTypeOf<SchemaResult<Rows>>();
    expectTypeOf(Pair.seal({ at: [1, ["a"]] })).toEqualTypeOf<SchemaResult<Pair>>();
  });

  test("may hold a Val, which the schema takes as the Val or as its payload", () => {
    type Money = Val<"Money", { amount: number; tags: string[] }>;
    type Shop = Val<"Shop", { price: Money }>;
    type Plain = { price: { amount: number; tags: string[] } };
    const price = Val.of<Money>({ amount: 1, tags: [] });
    const output = { price };
    const typed = <I, O>() => outputs(output) as StandardSchema<I, O>;

    const Whole = Val.companion<Shop>()
      .use(schema(typed<{ price: Money }, { price: Money }>()))
      .build();
    const Built = Val.companion<Shop>().use(schema(typed<Plain, { price: Money }>())).build();
    // @ts-expect-error -- the output holds a plain object where the payload holds a `Money`
    Val.companion<Shop>().use(schema(typed<Plain, Plain>()));

    expect(Whole.seal(output)).toEqual({ value: output });
    expect(Built.fromRaw({ price: { amount: 1, tags: [] } })).toEqual({ value: output });
  });
});

test("a payload holding a record, or an array of itself, fits a schema of the same shape", () => {
  type Stock = Val.Record<"Stock", { [key: string]: number }>;
  type Store = Val<"Store", { stock: Stock }>;
  type Chain = Val<"Chain", Rec<Chain>[]>;
  const stock = Val.Record.companion<Stock>()
    .build()
    .fromEntries([["a", 1]]);
  const raw = outputs({ stock }) as StandardSchema<
    { stock: Record<string, number> },
    { stock: Stock }
  >;
  const Store = Val.companion<Store>().use(schema(raw)).build();
  const Chain = Val.companion<Chain>()
    .use(schema(outputs<Chain[]>([])))
    .build();

  expect(Store.fromRaw({ stock: { a: 1 } })).toEqual({ value: { stock: { a: 1 } } });
  expectTypeOf(Chain.seal([])).toEqualTypeOf<SchemaResult<Chain>>();
});

test("a trait's member named `fromRaw` is a type error at `use`", () => {
  type Raw = Trait<"Raw", { name: string }, { fromRaw: (self: Self) => string }>;
  type Pet = Val<"Pet", { age: number }, Raw>;
  type Animal = Enum<"Animal", { Dog: Raw; Cat: { lives: number } }>;

  // @ts-expect-error -- the trait takes the name
  Val.companion<Pet>().use(schema(type({ name: "string", age: "number" })));
  // @ts-expect-error -- the same on a variant
  Enum.companion<Animal>().Dog.use(schema(type({ _tag: "'Dog'", name: "string" })));
});

describe("schema on a record", () => {
  const Prices = type("Record<string, number>").pipe((prices) =>
    Object.fromEntries(Object.entries(prices).map(([key, value]) => [key, Math.round(value)])),
  );
  type Prices = Val.Record<"Prices", { [key: string]: number }>;
  const Table = Val.Record.companion<Prices>().use(schema(Prices)).build();

  test("checks the entries and normalizes on `fromRaw`", () => {
    expect(Table.fromEntries([["a", 1.5]]).issues).toHaveLength(1);
    expect(Table.fromRaw({ a: 1.5 })).toEqual({ value: { a: 2 } });
    expectTypeOf(Table.fromRaw({})).toEqualTypeOf<SchemaResult<Prices>>();
    expectTypeOf(Table.fromEntries([])).toEqualTypeOf<SchemaResult<Prices>>();

    const Hidden = Val.Record.companion<Prices>()
      .option<Private<"fromRaw">>()
      .use(schema(Prices))
      .build();
    expectTypeOf(Hidden).not.toHaveProperty("fromRaw");
  });

  test("may hold readonly arrays, though a schema declares mutable ones", () => {
    type Groups = Val.Record<"SchemaGroups", { [key: string]: readonly string[] }>;
    const Groups = Val.Record.companion<Groups>()
      .use(schema(type("Record<string, string[]>")))
      .build();

    expect(Groups.fromEntries([["a", ["x"]]])).toEqual({ value: { a: ["x"] } });
  });

  test("takes a schema whose output holds the key Val's keys, and no other", () => {
    type Id = Val<"Id", string>;
    type Other = Val<"OtherId", string>;
    type Ranks = Val.Record<"Ranks", { [key: Id]: number }>;
    const ranks = Val.Record.companion<Ranks>();
    const typed = <O>() => outputs({ a: 1 }) as StandardSchema<Record<string, number>, O>;
    const Ranks = ranks.use(schema(typed<Record<Id, number>>())).build();

    expect(Ranks.fromRaw({ a: 1 })).toEqual({ value: { a: 1 } });
    expect(Ranks.fromEntries([[Val.of<Id>("a"), 1]])).toEqual({ value: { a: 1 } });
    // The output may be the record itself.
    ranks.use(schema(typed<Ranks>()));
    // @ts-expect-error -- the output's keys are plain strings
    ranks.use(schema(typed<Record<string, number>>()));
    // @ts-expect-error -- `b` is not a key
    ranks.use(schema(typed<{ b: number }>()));
    // @ts-expect-error -- nor in one member of a union
    ranks.use(schema(typed<Record<Id, number> | Record<string, number>>()));
    // @ts-expect-error -- the output may hold any key
    ranks.use(schema(typed<{}>()));
    // @ts-expect-error -- the values are strings
    ranks.use(schema(typed<Record<Id, string>>()));
    // @ts-expect-error -- the input is keyed by another Val
    ranks.use(schema(outputs({}) as StandardSchema<Record<Other, number>, Record<Id, number>>));
    // @ts-expect-error -- the input takes one key
    ranks.use(schema(outputs({ a: 1 }) as StandardSchema<{ a: number }, Record<Id, number>>));
    // @ts-expect-error -- nor may that key be optional
    ranks.use(schema(outputs({ a: 1 }) as StandardSchema<{ a?: number }, Record<Id, number>>));
    type Mixed = Record<Id, number> & Record<`x-${string}`, string>;
    // @ts-expect-error -- an `Id` can start with `x-`, where the input takes a string
    ranks.use(schema(outputs({}) as StandardSchema<Mixed, Record<Id, number>>));
  });

  test("takes a schema whose output holds keys that match the pattern, and no other", () => {
    type Headers = Val.Record<"SchemaHeaders", { [key: `x-${string}`]: number }>;
    type Fields = Record<`x-${string}`, number>;
    const headers = Val.Record.companion<Headers>();
    const typed = <O>() => outputs({ "x-a": 1 }) as StandardSchema<Record<string, number>, O>;
    const Headers = headers.use(schema(typed<Fields>())).build();

    expect(Headers.fromRaw({ "x-a": 1 })).toEqual({ value: { "x-a": 1 } });
    expect(Headers.fromEntries([["x-a", 1]])).toEqual({ value: { "x-a": 1 } });
    headers.use(schema(outputs<Fields>({})));
    // An interface fits no `string` index signature.
    interface Declared {
      [key: `x-${string}`]: number;
    }
    headers.use(schema(typed<Declared>()));
    // A numeric key is a string at run time.
    type Counts = Val.Record<"SchemaCounts", { [key: `${number}`]: number }>;
    Val.Record.companion<Counts>().use(schema(typed<Record<number, number>>()));
    Val.Record.companion<Counts>().use(schema(outputs<Record<number, number>>({})));
    // @ts-expect-error -- the output's keys are any strings
    headers.use(schema(typed<Record<string, number>>()));
    // @ts-expect-error -- `z` does not match the pattern
    headers.use(schema(typed<{ z: number }>()));
    // @ts-expect-error -- a numeric key does not match `x-`
    headers.use(schema(typed<Record<number, number>>()));
    const reads = <I>() => outputs({}) as StandardSchema<I, Fields>;
    // An input that declares no key takes any keys.
    headers.use(schema(reads<unknown>()));
    headers.use(schema(reads<object>()));
    // One member of a union takes the record.
    headers.use(schema(reads<Fields | Record<`y-${string}`, number>>()));
    // @ts-expect-error -- the input takes other keys
    headers.use(schema(reads<Record<`y-${string}`, number>>()));
    // @ts-expect-error -- one member takes other keys, and the other takes other values
    headers.use(schema(reads<Record<`y-${string}`, number> | Record<`x-${string}`, string>>()));
  });

  test("takes a schema whose input holds every pattern of the record", () => {
    type Both = { [key: `x-${string}`]: number; [key: `y-${string}`]: number };
    type Pairs = Val.Record<"SchemaPairs", Both>;
    const pairs = Val.Record.companion<Pairs>();
    const reads = <I>() => outputs({}) as StandardSchema<I, Both>;

    pairs.use(schema(reads<Both>()));
    // @ts-expect-error -- the input takes one of the patterns
    pairs.use(schema(reads<Record<`x-${string}`, number>>()));
    // @ts-expect-error -- no member of the union takes both
    pairs.use(schema(reads<Record<`x-${string}`, number> | Record<`y-${string}`, number>>()));
  });
});

describe("schema inside a plugin", () => {
  test("keeps `fromRaw`, and its name", () => {
    const Wrapped = Val.companion<User>()
      .use((b) => b.use(schema(Name)).implAssoc(() => ({ zero: () => 0 })))
      .build();

    expect(Wrapped.fromRaw.nocopy(PADDED)).toEqual({ value: INPUT });
    expect(Wrapped.zero()).toBe(0);
    const Nested = Val.companion<User>()
      .use((b) => b.use(schema(Name)).use((c) => c.implAssoc(() => ({ zero: () => 0 }))))
      .build();
    expect(Nested.fromRaw(PADDED)).toEqual({ value: INPUT });
    Val.companion<User>().use((b) =>
      // @ts-expect-error -- the name is taken
      b.use(schema(Name)).implAssoc(() => ({ fromRaw: () => 0 })),
    );
  });
});

test("a step after `schema` inside a plugin receives its seal", () => {
  const Made = Val.companion<User>()
    .use((b) => b.use(schema(Name)).implAssoc(({ seal }) => ({ make: () => seal(INPUT) })))
    .build();

  expect(Made.make()).toEqual({ value: INPUT });
  expectTypeOf(Made.make()).toEqualTypeOf<SchemaResult<User>>();
});

describe("schema on a variant", () => {
  const Circle = type({ _tag: "'Circle'", label: "string.trim" });
  type Shape = Enum<"Shape", { Circle: { label: string }; Square: { side: number } }>;
  const Shape = Enum.companion<Shape>().Circle.use(schema(Circle, toOutcome)).build();

  test("takes the tag with the payload, on `seal` and on `fromRaw`", () => {
    const input = { _tag: "Circle" as const, label: " a " };

    expect(Shape.Circle.seal(input)).toMatchObject({ ok: false });
    expect(Shape.Circle.fromRaw(input)).toEqual({ ok: true, value: { ...input, label: "a" } });
    expect(Shape.Circle.create({ label: "a" })).toMatchObject({ ok: true });
    expectTypeOf(Shape.Circle.fromRaw(input)).toEqualTypeOf<Outcome<VariantOf<Shape, "Circle">>>();
    expectTypeOf(Shape.Circle.seal(input)).toEqualTypeOf<Outcome<VariantOf<Shape, "Circle">>>();
  });

  test("goes through the variant's schema from the enum's `seal`", () => {
    const sealed = Shape.seal({ _tag: "Circle", label: "a" });

    expect(sealed).toEqual({ ok: true, value: { _tag: "Circle", label: "a" } });
    expect(Shape.seal({ _tag: "Circle", label: " a " })).toMatchObject({ ok: false });
    expectTypeOf(sealed).toEqualTypeOf<
      Outcome<VariantOf<Shape, "Circle">> | VariantOf<Shape, "Square">
    >();
  });

  test("is a type error on the enum itself", () => {
    // @ts-expect-error -- a schema applies to a Val, a record or a variant
    Enum.companion<Shape>().use(schema(Circle.or({ _tag: "'Square'", side: "number" })));
  });

  test("rejects `use` once the variant's seal or `create` is registered", () => {
    Enum.companion<Shape>()
      .Circle.implSeal((_payload, sealed) => sealed())
      // @ts-expect-error -- the seal is taken
      .Circle.use(schema(Circle));
    Enum.companion<Shape>()
      .Circle.implCreate(() => ({ label: "made" }))
      // @ts-expect-error -- `use` goes before `implCreate`
      .Circle.use(schema(Circle));
  });

  test("reaches the variant's later step", () => {
    const Read = Enum.companion<Shape>()
      .Circle.use(schema(Circle))
      .Circle.implAssoc(({ fromRaw }) => ({
        read: (label: string) => fromRaw({ _tag: "Circle", label }),
      }))
      .build();

    expect(Read.Circle.read(" a ")).toEqual({ value: { _tag: "Circle", label: "a" } });
  });

  test("gives a later step inside a plugin the `create` that returns the result", () => {
    const Made = Enum.companion<Shape>()
      .Circle.use((b) =>
        b
          .use(schema(Circle))
          .implAssoc(({ create }) => ({ make: (label: string) => create({ label }) })),
      )
      .build();

    expect(Made.Circle.make("a")).toEqual({ value: { _tag: "Circle", label: "a" } });
    expectTypeOf(Made.Circle.make("a")).toEqualTypeOf<SchemaResult<VariantOf<Shape, "Circle">>>();
  });

  test("is hidden by `Private`, on the enum or on the variant", () => {
    const Square = type({ _tag: "'Square'", side: "number" });
    const input = { _tag: "Circle" as const, label: "a" };
    const Raw = Enum.companion<Shape>()
      .option<Private<"seal">>()
      .Circle.use(schema(Circle))
      .build();
    const Whole = Enum.companion<Shape>()
      .option<Private<"fromRaw">>()
      .Circle.use(schema(Circle))
      .build();
    const One = Enum.companion<Shape>()
      .Circle.option<Private<"fromRaw">>()
      .Circle.use(schema(Circle))
      .build();
    const Other = Enum.companion<Shape>()
      .Square.option<Private<"fromRaw">>()
      .Square.use(schema(Square))
      .Circle.use(schema(Circle))
      .build();
    const unregistered = Enum.companion<Shape>()
      .Square.option<Private<"fromRaw">>()
      .Circle.use(schema(Circle));
    const unregisteredOnEnum = Enum.companion<Shape>().option<Private<"fromRaw">>();

    expect(Raw.Circle.fromRaw(input)).toEqual({ value: input });
    expectTypeOf(Whole.Circle).not.toHaveProperty("fromRaw");
    expectTypeOf(One.Circle).not.toHaveProperty("fromRaw");
    expectTypeOf(Other.Square).not.toHaveProperty("fromRaw");
    expect(One.Circle.seal(input)).toEqual({ value: input });
    expect(Other.Circle.fromRaw(input)).toEqual({ value: input });
    // @ts-expect-error `Square` has no `fromRaw`
    unregistered.build();
    // @ts-expect-error neither the enum nor any variant has `fromRaw`
    unregisteredOnEnum.build();
  });

  test("cannot be taken by a variant's member", () => {
    Enum.companion<Shape>()
      .Circle.use(schema(Circle))
      // @ts-expect-error -- the name is taken
      .Circle.implAssoc(() => ({ fromRaw: () => 0 }));
  });

  test("gives the enum and the other variants no `fromRaw`", () => {
    expect(Shape).not.toHaveProperty("fromRaw");
    expect(Shape.Square).not.toHaveProperty("fromRaw");
    expectTypeOf(Shape).not.toHaveProperty("fromRaw");
    expectTypeOf(Shape.Square).not.toHaveProperty("fromRaw");
  });

  test("keeps the variant's later steps", () => {
    const Made = Enum.companion<Shape>()
      .Circle.use(schema(Circle))
      .Circle.implCreate(() => ({ label: "made" }))
      .Circle.implAssoc(() => ({ zero: () => 0 }))
      .build();

    expect(Made.Circle.create()).toMatchObject({ value: { label: "made" } });
    expect(Made.Circle.fromRaw({ _tag: "Circle", label: "a" })).toHaveProperty("value");
    expect(Made.Circle.zero()).toBe(0);
  });
});

describe("toSchema", () => {
  const validate = <I, O>(standard: StandardSchemaV1<I, O>, input: unknown) =>
    standard["~standard"].validate(input);

  test("normalizes and validates with `fromRaw`", () => {
    const standard = toSchema(User);

    expect(validate(standard, PADDED)).toEqual({ value: INPUT });
    expect(validate(standard, { ...INPUT, name: 1 })).toMatchObject({
      issues: [{ path: ["name"] }],
    });
    expect(standard["~standard"]).toMatchObject({ version: 1, vendor: "valof" });
    expectTypeOf(standard["~standard"].validate).returns.toEqualTypeOf<SchemaResult<User>>();
  });

  test("declares the input of `fromRaw` and the Val as its types", () => {
    const standard = toSchema(User);

    expectTypeOf<StandardSchemaV1.InferInput<typeof standard>>().toEqualTypeOf<
      typeof Name.inferIn
    >();
    expectTypeOf<StandardSchemaV1.InferOutput<typeof standard>>().toEqualTypeOf<User>();
  });

  test("copies the schema's output, which can be the input itself", () => {
    const input = structuredClone(INPUT);
    const made = toSchema(User)["~standard"].validate(input);

    expect(made.issues === undefined && made.value).toEqual(INPUT);
    expect(made.issues === undefined && made.value.address).not.toBe(input.address);
    expect(Object.isFrozen(input.address)).toBe(false);
  });

  test("takes a second argument's result that has `value` or `issues`", () => {
    const Converted = Val.companion<User>().use(schema(Name, toOutcome)).build();
    const standard = toSchema(Converted);

    expect(validate(standard, PADDED)).toMatchObject({ value: INPUT });
    expect(validate(standard, 1)).toHaveProperty("issues");
    expectTypeOf<StandardSchemaV1.InferOutput<typeof standard>>().toEqualTypeOf<User>();
  });

  test("leaves the `value` of a failure out of the output", () => {
    type Failure = { issues: readonly SchemaIssue[]; value: undefined };
    const Made = {
      fromRaw: (_input: string): { value: User } | Failure => ({ issues: [], value: undefined }),
    };
    const standard = toSchema(Made);

    expectTypeOf<StandardSchemaV1.InferOutput<typeof standard>>().toEqualTypeOf<User>();
  });

  test("takes a `fromRaw` that `implAssoc` registers, on a Val or an enum", () => {
    type Port = Val<"Port", number>;
    const Port = Val.companion<Port>()
      .implAssoc(({ seal }) => ({
        fromRaw: (text: string): SchemaResult<Port> =>
          /^\d+$/.test(text) ? { value: seal(Number(text)) } : { issues: [{ message: "digits" }] },
      }))
      .build();
    type Light = Enum<"Light", { On: { level: number }; Off: {} }>;
    const Light = Enum.companion<Light>()
      .implAssoc(({ seal }) => ({
        fromRaw: (level: number): SchemaResult<Light> => ({
          value: seal(level > 0 ? { _tag: "On", level } : { _tag: "Off" }),
        }),
      }))
      .build();
    const port = toSchema(Port);
    const light = toSchema(Light);

    expect(validate(port, "80")).toEqual({ value: 80 });
    expect(validate(port, "x")).toEqual({ issues: [{ message: "digits" }] });
    expect(validate(light, 2)).toEqual({ value: { _tag: "On", level: 2 } });
    // The input is the string `fromRaw` takes, not the payload.
    expectTypeOf<StandardSchemaV1.InferInput<typeof port>>().toEqualTypeOf<string>();
    expectTypeOf<StandardSchemaV1.InferOutput<typeof light>>().toEqualTypeOf<Light>();
  });

  test("takes an enum's variant", () => {
    type Shape = Enum<"RawShape", { Circle: { label: string }; Square: { side: number } }>;
    const Circle = type({ _tag: "'Circle'", label: "string.trim" });
    const Shape = Enum.companion<Shape>().Circle.use(schema(Circle)).build();
    const standard = toSchema(Shape.Circle);

    expect(validate(standard, { _tag: "Circle", label: " a " })).toEqual({
      value: { _tag: "Circle", label: "a" },
    });
    expectTypeOf<StandardSchemaV1.InferOutput<typeof standard>>().toEqualTypeOf<
      VariantOf<Shape, "Circle">
    >();
  });

  test("takes the `fromRaw` a step receives, which `Private` hides from the companion", () => {
    const Hidden = Val.companion<User>()
      .option<Private<"fromRaw">>()
      .use(schema(Name))
      .implAssoc(({ fromRaw }) => ({ standard: () => toSchema({ fromRaw }) }))
      .build();

    expect(validate(Hidden.standard(), PADDED)).toEqual({ value: INPUT });
  });

  test("rejects a companion without a `fromRaw` that returns the result", () => {
    type Shape = Enum<"BareShape", { Circle: { label: string }; Square: { side: number } }>;
    const Bare = Val.companion<User>().build();
    const Loose = Val.companion<User>()
      .use(schema(Name, (result) => (result.issues ? undefined : result.value)))
      .build();
    const Unsealed = { fromRaw: (input: string): SchemaResult<string> => ({ value: input }) };
    const Pair = {
      fromRaw: (name: string, _age: number): SchemaResult<User> => User.fromRaw({ ...INPUT, name }),
    };
    const Async = { fromRaw: async (input: typeof INPUT) => User.fromRaw(input) };

    // @ts-expect-error -- no `fromRaw`
    toSchema(Bare);
    // @ts-expect-error -- nor on an enum
    toSchema(Enum.companion<Shape>().build());
    // @ts-expect-error -- `fromRaw` returns the Val or `undefined`
    toSchema(Loose);
    // @ts-expect-error -- the value is not a Val
    toSchema(Unsealed);
    // @ts-expect-error -- `fromRaw` takes two arguments
    toSchema(Pair);
    // @ts-expect-error -- `fromRaw` returns a promise
    toSchema(Async);
    // @ts-expect-error -- one of the companions has no `fromRaw`
    toSchema(User as typeof User | typeof Bare);
    // @ts-expect-error -- `value` may be missing beside `issues`
    toSchema({
      fromRaw: (_text: string): { value?: User; issues?: readonly SchemaIssue[] } => ({}),
    });
    const failing = { fromRaw: (_text: string): { issues: SchemaIssue[] } => ({ issues: [] }) };
    // @ts-expect-error -- `fromRaw` returns no value
    toSchema(failing);
    // @ts-expect-error -- `build` is missing
    toSchema(Val.companion<User>().use(schema(Name)));
  });
});

describe("toSchema inside another schema", () => {
  type Id = Val<"RawId", string>;
  const Id = Val.companion<Id>()
    .implSeal((text, sealed) => (text.startsWith("id-") ? sealed() : undefined))
    .build();
  type Headers = Val.Record<"RawHeaders", { [key: `x-${string}`]: number }>;
  type Ranks = Val.Record<"RawRanks", { [id: Id]: readonly number[] }>;

  const HeadersSchema = type("Record<string, number>").pipe((entries, ctx) => {
    const headers: Record<`x-${string}`, number> = {};
    for (const [key, value] of Object.entries(entries)) {
      if (!key.startsWith("x-")) return ctx.error("keyed by `x-`");
      headers[key as `x-${string}`] = value;
    }
    return headers;
  });
  const RanksSchema = type("Record<string, number[]>").pipe((entries, ctx) => {
    const ranks: Record<Id, number[]> = {};
    for (const [key, value] of Object.entries(entries)) {
      const id = Id.seal(key);
      if (!id) return ctx.error("keyed by ids");
      ranks[id] = value;
    }
    return ranks;
  });
  const Headers = Val.Record.companion<Headers>().use(schema(HeadersSchema)).build();
  const Ranks = Val.Record.companion<Ranks>().use(schema(RanksSchema)).build();

  const PageSchema = type({
    author: toSchema(User),
    headers: toSchema(Headers),
    ranks: toSchema(Ranks),
  });
  type Page = Val<"Page", typeof PageSchema.infer>;
  const Page = Val.companion<Page>().use(schema(PageSchema)).build();
  const RAW = { author: PADDED, headers: { "x-a": 1 }, ranks: { "id-a": [1] } };
  const PAGE = { ...RAW, author: INPUT };

  test("normalizes a nested Val, and records keyed by a pattern and by a Val", () => {
    const made = Page.fromRaw(RAW);

    expect(made).toEqual({ value: PAGE });
    expectTypeOf(made).toEqualTypeOf<SchemaResult<Page>>();
    expectTypeOf<Page>().toHaveProperty("author").toEqualTypeOf<User>();
    expectTypeOf<Page>().toHaveProperty("headers").toEqualTypeOf<Headers>();
    expectTypeOf<Page>().toHaveProperty("ranks").toEqualTypeOf<Ranks>();
  });

  test("reports the issues of each nested schema", () => {
    const issues = Page.fromRaw({
      author: { ...INPUT, name: 1 as never },
      headers: { "y-a": 1 },
      ranks: { a: [1] },
    }).issues;

    expect(issues?.map(({ path }) => path?.[0])).toEqual(["author", "headers", "ranks"]);
  });

  test("seals a payload that holds the nested Vals", () => {
    const made = Page.fromRaw(RAW);
    if (made.issues) throw new Error("the input is valid");

    expect(Page.seal(made.value)).toEqual({ value: PAGE });
  });

  test("declares a record's input with the arrays the schema takes", () => {
    const standard = toSchema(Ranks);

    expectTypeOf<StandardSchemaV1.InferInput<typeof standard>>().toEqualTypeOf<
      Record<string, number[]> | Record<Id, number[]>
    >();
  });

  test("takes the `PayloadOf` of a Val that holds a Val and an array, as a client sends it", () => {
    const PostSchema = type({ author: toSchema(User), votes: "number[]" });
    type Post = Val<"SentPost", typeof PostSchema.infer>;
    const Post = Val.companion<Post>().use(schema(PostSchema)).build();
    const standard = toSchema(Post);

    expectTypeOf<PayloadOf<Post>>().toExtend<StandardSchemaV1.InferInput<typeof standard>>();
  });

  test("takes the `PayloadOf` of a record, alone and in a Val, as a client sends it", () => {
    type Scores = Val.Record<"RawScores", { [id: Id]: number }>;
    const Scores = Val.Record.companion<Scores>()
      .use(schema(type("Record<string, number>").as<Record<Id, number>>()))
      .build();
    const SheetSchema = type({ headers: toSchema(Headers), scores: toSchema(Scores) });
    type Sheet = Val<"Sheet", typeof SheetSchema.infer>;
    const Sheet = Val.companion<Sheet>().use(schema(SheetSchema)).build();
    const headers = toSchema(Headers);
    const scores = toSchema(Scores);
    const sheet = toSchema(Sheet);

    expectTypeOf<PayloadOf<Headers>>().toExtend<StandardSchemaV1.InferInput<typeof headers>>();
    expectTypeOf<PayloadOf<Scores>>().toExtend<StandardSchemaV1.InferInput<typeof scores>>();
    expectTypeOf<PayloadOf<Sheet>>().toExtend<StandardSchemaV1.InferInput<typeof sheet>>();
  });

  test("fits a schema two levels up", () => {
    const BookSchema = type({ first: toSchema(Page) });
    type Book = Val<"Book", { first: Page }>;
    const Book = Val.companion<Book>().use(schema(BookSchema)).build();

    expect(Book.fromRaw({ first: RAW })).toEqual({ value: { first: PAGE } });
  });

  test("does not fit where `fromRaw` takes something other than the payload", () => {
    const Parsed = {
      fromRaw: (text: string): SchemaResult<User> => User.fromRaw(JSON.parse(text)),
    };
    type Post = Val<"Post", { author: User }>;
    type Request = Val<"Request", { headers: Headers }>;

    // @ts-expect-error -- the input is a string
    Val.companion<Post>().use(schema(type({ author: toSchema(Parsed) })));
    const request = Val.companion<Request>();
    const reads = <I>() => ({ fromRaw: (_input: I): SchemaResult<Headers> => Headers.fromRaw({}) });
    // @ts-expect-error -- the input takes other values
    request.use(schema(type({ headers: toSchema(reads<Record<string, string>>()) })));
    // @ts-expect-error -- the input takes other keys
    request.use(schema(type({ headers: toSchema(reads<Record<`y-${string}`, number>>()) })));
  });
});
