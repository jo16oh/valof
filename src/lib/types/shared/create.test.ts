import { expectTypeOf, test } from "vite-plus/test";

import type { Invalid } from "../../val.ts";
import type { Argumentless, CheckedReturn } from "./create.ts";

type Payload = { readonly id: string };

test("`CheckedReturn` reports a return that is not the payload", () => {
  expectTypeOf<CheckedReturn<Payload, { id: string }>>().toBeUnknown();
  expectTypeOf<CheckedReturn<Payload, { id: number }>>().toEqualTypeOf<
    Invalid<"`create` must return the payload">
  >();
});

test("`Argumentless` reports an argument before a wrong payload", () => {
  expectTypeOf<Argumentless<Payload, (id: string) => { id: number }>>().toEqualTypeOf<
    Invalid<"`.implCreate.noseal` takes a function with no arguments">
  >();
});
