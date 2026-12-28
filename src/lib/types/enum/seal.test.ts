import { expectTypeOf, test } from "vite-plus/test";

import type { Invalid } from "../../val.ts";
import type { CheckedSeal } from "./seal.ts";

test("`CheckedSeal` reports a seal that takes something other than the payload", () => {
  type Expected = (value: { readonly r: number }, sealed: () => string) => unknown;
  type Checked = CheckedSeal<Expected, [value: { readonly side: number }], string>;
  expectTypeOf<Checked>().returns.toEqualTypeOf<
    Invalid<"a seal is one function taking the read-only payload, and the default seal alone after it">
  >();
});
