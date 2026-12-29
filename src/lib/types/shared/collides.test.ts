import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Collides } from "./collides.ts";

describe("Collides", () => {
  test("an array beside a tuple counts as holding a value in common, whatever their elements", () => {
    expectTypeOf<Collides<{ a: string[] } | { a: [number] }>>().toEqualTypeOf<true>();
  });

  test("two tuples hold a value in common where their elements do", () => {
    expectTypeOf<Collides<{ a: [string] } | { a: [string | number] }>>().toEqualTypeOf<true>();
  });
});
