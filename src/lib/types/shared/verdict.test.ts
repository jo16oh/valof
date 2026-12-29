import { describe, expectTypeOf, test } from "vite-plus/test";

import type { Self, Trait } from "../../index.ts";
import type { Fits } from "./verdict.ts";

type Named = Trait<"Named", { name: string; nick: string }, { greet: (self: Self) => string }>;
type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;

describe("Fits", () => {
  test("names the redeclared field alone, not the others of the payload or the trait", () => {
    expectTypeOf<
      Fits<{ id: string; name: string }, Named>
    >().toEqualTypeOf<"a payload cannot redeclare the trait's field `name`; the trait already adds it">();
  });

  test("reports a union of traits", () => {
    expectTypeOf<
      Fits<{ id: string }, Named | Weighed>
    >().toEqualTypeOf<"declare several traits with `&`, not `|`">();
  });
});
