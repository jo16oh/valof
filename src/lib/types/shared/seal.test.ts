import { describe, expectTypeOf, test } from "vite-plus/test";

import type { SeedOf, Val } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { CheckedSeal } from "./seal.ts";

type Money = Val<"Money", { yen: number }>;

describe("CheckedSeal", () => {
  test("reports an async seal", () => {
    expectTypeOf<CheckedSeal<Money, [SeedOf<Money>], Promise<Money>>>().toEqualTypeOf<
      Invalid<"a seal is synchronous; await before sealing">
    >();
  });

  test("reports a seal that takes something other than the payload", () => {
    expectTypeOf<CheckedSeal<Money, [{ readonly usd: number }], Money>>().returns.toEqualTypeOf<
      Invalid<"a seal is one function taking the read-only payload, and the default seal alone after it">
    >();
  });
});
