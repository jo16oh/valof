import { expect, test } from "vite-plus/test";

import { BypassedCompanion, UnusedMember } from "./support.ts";

// Fails if the constants hold the `Dyn`s in `RULES`, which `toEqual` finds equal. See `Reported`.
test("an expectation with another rule does not match", () => {
  expect({ rule: UnusedMember }).not.toEqual({ rule: BypassedCompanion });
});
