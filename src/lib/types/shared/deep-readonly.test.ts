import { expectTypeOf, test } from "vite-plus/test";

import type { RecordOf } from "../../val.ts";
import type { DeepReadonly } from "./deep-readonly.ts";

test("`DeepReadonly` makes a record's entries read-only, and what they hold", () => {
  expectTypeOf<DeepReadonly<RecordOf<string, { tags: string[] }>>>().toEqualTypeOf<{
    readonly [key: string]: { readonly tags: readonly string[] } | undefined;
  }>();
});
