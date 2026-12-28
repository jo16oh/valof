import { expectTypeOf, test } from "vite-plus/test";

import type { Self, Trait } from "../../index.ts";
import type { SharedIn } from "./declaration.ts";

type Named = Trait<"Named", { name: string }, { greet: (self: Self) => string }>;

test("`SharedIn` keeps the declared fields beside the ones the traits require", () => {
  type Fields = SharedIn<{ id: string } & Named>;
  expectTypeOf<{ [K in keyof Fields]: Fields[K] }>().toEqualTypeOf<{ id: string; name: string }>();
});
