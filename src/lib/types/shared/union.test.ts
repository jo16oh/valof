import { expectTypeOf, test } from "vite-plus/test";

import type { OneLiteral } from "./union.ts";

test("`OneLiteral` gives the message for a name that is not a string", () => {
  expectTypeOf<OneLiteral<1, "the message">>().toEqualTypeOf<"the message">();
});
