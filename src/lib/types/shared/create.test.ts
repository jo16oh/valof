import { expectTypeOf, test } from "vite-plus/test";

import type { Invalid } from "../../val.ts";
import type { CheckedReturn, NoArguments } from "./create.ts";

type Payload = { readonly id: string };

test("`CheckedReturn` reports a return that is not the payload", () => {
  expectTypeOf<CheckedReturn<Payload, { id: string }>>().toBeUnknown();
  expectTypeOf<CheckedReturn<Payload, { id: number }>>().toEqualTypeOf<
    Invalid<"`create` must return the payload">
  >();
});

test("`NoArguments` reports a parameter, including an optional or a rest one", () => {
  type Reported = Invalid<"`.implCreate.noseal` takes a function with no arguments">;
  expectTypeOf<NoArguments<[]>>().toBeUnknown();
  expectTypeOf<NoArguments<[id: string]>>().toEqualTypeOf<Reported>();
  expectTypeOf<NoArguments<[id?: string]>>().toEqualTypeOf<Reported>();
  expectTypeOf<NoArguments<string[]>>().toEqualTypeOf<Reported>();
});
