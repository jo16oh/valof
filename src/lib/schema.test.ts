import { type } from "arktype";
import { describe, expect, expectTypeOf, test } from "vite-plus/test";

import {
  Enum,
  Val,
  withSchema,
  type SchemaIssue,
  type SchemaResult,
  type VariantOf,
} from "./index.ts";
import type { Schema } from "./schema.ts";

const Name = type({ name: "string", address: { city: "string" } });
type User = Val<"User", typeof Name.infer>;
const User = Val.companion<User>().implSeal(withSchema(Name)).build();

const INPUT = { name: "alice", address: { city: "Tokyo" } };

type Outcome<T> = { ok: true; value: T } | { ok: false; issues: readonly SchemaIssue[] };
const toOutcome = <T>(result: SchemaResult<T>): Outcome<T> =>
  result.issues ? { ok: false, issues: result.issues } : { ok: true, value: result.value };

describe("withSchema", () => {
  test("returns the sealed value as a Standard Schema success", () => {
    const sealed = User.seal(INPUT);

    expect(sealed).toEqual({ value: INPUT });
    expectTypeOf(sealed).toEqualTypeOf<SchemaResult<User>>();
  });

  test("returns the schema's issues without sealing", () => {
    const sealed = User.sealRaw({ ...INPUT, name: 1 });

    expect(sealed.issues?.map((issue) => issue.path)).toEqual([["name"]]);
    expect(sealed).not.toHaveProperty("value");
  });

  // A schema's output would lose the identity of the subtrees `patch` left alone.
  test("seals the input, not the schema's output", () => {
    const Trimmed = type({ name: "string.trim" });
    type Padded = Val<"Padded", typeof Trimmed.infer>;
    const Padded = Val.companion<Padded>().implSeal(withSchema(Trimmed)).build();

    expect(Padded.seal({ name: " bob " })).toEqual({ value: { name: " bob " } });
  });

  test("`patch` goes through the schema and shares the untouched subtrees", () => {
    const user = Val.of<User>(INPUT);
    const patched = User.patch(user, (draft) => {
      draft.name = "bob";
    });

    expect(patched.issues).toBeUndefined();
    expect(patched.issues === undefined && patched.value.address).toBe(user.address);
    expectTypeOf(patched).toEqualTypeOf<SchemaResult<User>>();
  });

  test("passes the whole result to the second argument", () => {
    const Converted = Val.companion<User>().implSeal(withSchema(Name, toOutcome)).build();
    const sealed = Converted.seal(INPUT);

    expect(sealed).toEqual({ ok: true, value: INPUT });
    expect(Converted.sealRaw({ ...INPUT, name: 1 })).toMatchObject({ ok: false });
    expectTypeOf(sealed).toEqualTypeOf<Outcome<User>>();
  });

  test("infers the return of a conversion written in place", () => {
    const Loose = Val.companion<User>()
      .implSeal(withSchema(Name, (result) => (result.issues ? undefined : result.value)))
      .build();

    expectTypeOf(Loose.seal(INPUT)).toEqualTypeOf<User | undefined>();
  });

  test.each([
    ["a promise", async () => ({ value: "x" })],
    // oxlint-disable-next-line unicorn/no-thenable -- a promise of another implementation
    ["a thenable", () => ({ then: () => undefined })],
  ])("throws where the schema returns %s", (_, validate) => {
    const Async = {
      "~standard": { version: 1 as const, vendor: "test", validate: validate as never },
    };
    type Id = Val<"AsyncId", string>;
    const Id = Val.companion<Id>().implSeal(withSchema<string>(Async)).build();

    expect(() => Id.seal("x")).toThrow(new TypeError("the schema must be synchronous"));
  });

  test("seals a primitive payload from a wider input", () => {
    const Hues = type("'red' | 'blue'");
    type Color = Val<"Color", typeof Hues.infer>;
    const Color = Val.companion<Color>().implSeal(withSchema(Hues)).build();

    expect(Color.sealRaw("green").issues).toHaveLength(1);
    expectTypeOf(Color.sealRaw).parameter(0).toEqualTypeOf<string>();
    expectTypeOf(Color.seal).parameter(0).toEqualTypeOf<"red" | "blue">();
  });

  test("seals an array payload", () => {
    const Names = type("string[]");
    type Tags = Val<"Tags", typeof Names.infer>;
    const Tags = Val.companion<Tags>().implSeal(withSchema(Names)).build();

    expect(Tags.seal(["a"])).toEqual({ value: ["a"] });
    expect(Tags.sealRaw([1]).issues).toHaveLength(1);
  });

  test("seals an enum and a variant of it", () => {
    type Shape = Enum<"SchemaShape", { Circle: { r: number }; Square: { side: number } }>;
    const Circle = type({ _tag: "'Circle'", r: "number" });
    const Whole = Enum.companion<Shape>()
      .implSeal(withSchema(Circle.or({ _tag: "'Square'", side: "number" })))
      .build();
    const Each = Enum.companion<Shape>().Circle.implSeal(withSchema(Circle, toOutcome)).build();

    expect(Whole.seal({ _tag: "Circle", r: 1 })).toEqual({ value: { _tag: "Circle", r: 1 } });
    expectTypeOf(Each.Circle.seal({ _tag: "Circle", r: 1 })).toEqualTypeOf<
      Outcome<VariantOf<Shape, "Circle">>
    >();
  });

  test("rejects a schema that does not fit the declaration", () => {
    const Wrong = type({ name: "number" });
    // @ts-expect-error -- the schema's `name` is not the declared type
    Val.companion<User>().implSeal(withSchema(Wrong));
    // @ts-expect-error -- the schema changes the type
    withSchema(type("string.numeric.parse"));

    // Its type would otherwise be inferred from the declaration, and fit any.
    const untyped = {
      "~standard": { version: 1 as const, vendor: "test", validate: () => ({ value: 1 }) },
    };
    // @ts-expect-error -- the schema declares no type
    Val.companion<User>().implSeal(withSchema(untyped));
    Val.companion<User>().implSeal(
      // @ts-expect-error -- the same with a second argument
      withSchema(untyped, toOutcome),
    );
  });

  test("copies on `seal`, and adopts on `seal.nocopy`", () => {
    const input = structuredClone(INPUT);
    const sealed = User.seal(input);
    expect(sealed.issues === undefined && sealed.value).not.toBe(input);
    expect(sealed.issues === undefined && Object.isFrozen(sealed.value)).toBe(true);

    const adopted = User.seal.nocopy(input);
    expect(adopted.issues === undefined && adopted.value).toBe(input);
  });

  test("leaves a rejected input untouched", () => {
    const input = { ...structuredClone(INPUT), name: 1 };
    User.sealRaw.nocopy(input);
    expect(Object.isFrozen(input)).toBe(false);
  });

  test("types the parameter by the payload's kind", () => {
    type Count = Val<"Count", number>;
    const Count = Val.companion<Count>()
      .implSeal(withSchema(type("number")))
      .build();
    type Big = Val<"Big", bigint>;
    const Big = Val.companion<Big>()
      .implSeal(withSchema(type("bigint")))
      .build();
    type Flag = Val<"Flag", boolean>;
    const Flag = Val.companion<Flag>()
      .implSeal(withSchema(type("boolean")))
      .build();

    expectTypeOf(Count.seal).parameter(0).toEqualTypeOf<number>();
    expectTypeOf(Big.seal).parameter(0).toEqualTypeOf<bigint>();
    expectTypeOf(Flag.seal).parameter(0).toEqualTypeOf<boolean>();
  });

  test("seals a payload of mixed primitives", () => {
    const Scalar = type("string | number");
    type Key = Val<"Key", typeof Scalar.infer>;
    const Key = Val.companion<Key>().implSeal(withSchema(Scalar)).build();

    expect(Key.seal(1)).toEqual({ value: 1 });
    expectTypeOf(Key.seal).parameter(0).toEqualTypeOf<string | number>();
  });

  test("types the parameter of a schema typed `any` as a record", () => {
    // oxlint-disable-next-line typescript/no-explicit-any -- an untyped schema
    const seal = withSchema(null as unknown as Schema<any>);
    expectTypeOf(seal).parameter(0).toEqualTypeOf<Record<string, unknown>>();
  });
});
