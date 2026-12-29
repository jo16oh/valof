import { expectTypeOf, test } from "vite-plus/test";

import type { Private, Unpatchable } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { NoOption } from "./options.ts";

test("`NoOption` tells a wrong form of option from a name that cannot be hidden", () => {
  type Form =
    Invalid<'`option` takes one option, as in `.option<Private<"seal">>()`, or several joined with `|`'>;
  type Kept = Invalid<"`Private` cannot hide a trait's member, or a name the companion keeps">;

  expectTypeOf<NoOption<Private<"seal"> | Unpatchable<"id">, "patch">>().toEqualTypeOf<[]>();
  expectTypeOf<NoOption<never, "patch">[0]>().toEqualTypeOf<Form>();
  expectTypeOf<NoOption<Private<"seal"> & Unpatchable<"id">, "patch">[0]>().toEqualTypeOf<Form>();
  expectTypeOf<NoOption<Private<"patch">, "patch">[0]>().toEqualTypeOf<Kept>();
});
