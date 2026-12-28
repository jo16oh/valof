import { expectTypeOf, test } from "vite-plus/test";

import type { Self, Trait } from "../../index.ts";
import type { LoneTrait, OneTrait } from "./one-trait.ts";

type Named = Trait<"Named", { name: string }, { greet: (self: Self) => string }>;
type Weighed = Trait<"Weighed", { kg: number }, { heavy: (self: Self) => boolean }>;

type AUnion =
  "a union of traits is not a trait; write `Impl<A> | Impl<B>` for a value implementing either";
type Several = "`Trait.companion` and `implTrait` take one trait; write one for each trait";

// The keys are the messages, so an `@ts-expect-error` on a trait would pass on any of them.
test("`OneTrait` takes several traits intersected, but not a union of them", () => {
  expectTypeOf<Extract<keyof OneTrait<Named & Weighed>, string>>().toBeNever();
  expectTypeOf<Extract<keyof OneTrait<Named | Weighed>, string>>().toEqualTypeOf<AUnion>();
});

test("`LoneTrait` takes one trait, not a union or an intersection", () => {
  expectTypeOf<Extract<keyof LoneTrait<Named>, string>>().toBeNever();
  expectTypeOf<Several>().toExtend<keyof LoneTrait<Named & Weighed>>();
  expectTypeOf<Several>().toExtend<keyof LoneTrait<Named | Weighed>>();
});
