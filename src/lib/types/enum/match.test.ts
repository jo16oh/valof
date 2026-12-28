import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Enum, Otherwise } from "../../index.ts";
import type { EnumArms } from "./match.ts";

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;

/** What `match` requires under the key `At`, of a literal that holds the keys `K`. */
type Arm<K extends PropertyKey, At extends K> = EnumArms<Shape, K>[At & keyof EnumArms<Shape, K>];

describe("EnumArms", () => {
  test("a key that names no variant is reported, beside `_` too", () => {
    type Stray = "this enum has no such variant";
    expectTypeOf<Arm<"Circle" | "Square" | "Cube", "Cube">>().toEqualTypeOf<Stray>();
    expectTypeOf<Arm<"Circle" | "_" | "Cube", "Cube">>().toEqualTypeOf<Stray>();
  });

  test("a handler for the rest that never runs is reported by its own name", () => {
    type All = "Circle" | "Square";
    expectTypeOf<
      Arm<All | "_", "_">
    >().toEqualTypeOf<"every variant has a handler, so `_` never runs">();
    expectTypeOf<
      Arm<All | typeof Otherwise, typeof Otherwise>
    >().toEqualTypeOf<"every variant has a handler, so `[Otherwise]` never runs">();
    expectTypeOf<
      Arm<"Circle" | "_" | typeof Otherwise, "_">
    >().toEqualTypeOf<"`[Otherwise]` handles the rest already">();
  });
});
