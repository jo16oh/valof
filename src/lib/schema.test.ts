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
    const sealed = User.seal({ ...INPUT, name: 1 });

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
    const user = User.seal(INPUT).issues === undefined ? Val.of<User>(INPUT) : undefined;
    const patched = User.patch(user!, (draft) => {
      draft.name = "bob";
    });

    expect(patched.issues).toBeUndefined();
    expect(patched.issues === undefined && patched.value.address).toBe(user!.address);
    expectTypeOf(patched).toEqualTypeOf<SchemaResult<User>>();
  });

  test("passes the whole result to the second argument", () => {
    const Converted = Val.companion<User>().implSeal(withSchema(Name, toOutcome)).build();
    const sealed = Converted.seal(INPUT);

    expect(sealed).toEqual({ ok: true, value: INPUT });
    expect(Converted.seal({ ...INPUT, name: 1 })).toMatchObject({ ok: false });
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

    expect(Color.seal("green").issues).toHaveLength(1);
    expectTypeOf(Color.seal).parameter(0).toEqualTypeOf<string>();
  });

  test("seals an array payload", () => {
    const Names = type("string[]");
    type Tags = Val<"Tags", typeof Names.infer>;
    const Tags = Val.companion<Tags>().implSeal(withSchema(Names)).build();

    expect(Tags.seal(["a"])).toEqual({ value: ["a"] });
    expect(Tags.seal([1]).issues).toHaveLength(1);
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
  });
});
