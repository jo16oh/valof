import { expectTypeOf, test } from "vite-plus/test";

import type { Enum } from "../../index.ts";
import type { UnhideableOnEnum } from "./options.ts";

test("`UnhideableOnEnum` holds each variant's name but `seal` and `create`", () => {
  type Step = Enum<"Step", { create: { a: 1 }; seal: { b: 1 }; Go: { c: 1 } }>;
  type Names = "create" | "seal" | "Go" | "match";
  expectTypeOf<Extract<UnhideableOnEnum<Step>, Names>>().toEqualTypeOf<"Go" | "match">();
});
