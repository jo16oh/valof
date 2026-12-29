import { expectTypeOf, test } from "vite-plus/test";

import type { Final, Self, Trait, Val } from "../../index.ts";
import type { Complete, Passes } from "./steps.ts";

type Named = Trait<"Named", { name: string }, { greet: Final<(self: Self) => string> }>;
type User = Val<"User", { id: string }, Named>;

test("`Complete` reports a trait's companion that leaves a `Final` member open", () => {
  expectTypeOf<
    Complete<Named, Record<never, never>>
  >().toEqualTypeOf<"this trait's companion has not implemented every member declared Final">();
});

test("`Passes` checks the arguments of a member that replaces the trait's own", () => {
  type Greet = { greet: (self: User, suffix?: string) => string };
  type Impl = NonNullable<Passes<Named, { greet: unknown }, Greet, unknown, never>[0]>;
  // The function returns the members, intersected with the message under each name.
  expectTypeOf<
    ReturnType<Impl>["greet"]
  >().toExtend<"a member cannot have an optional or default parameter. Pass `undefined` instead">();
});
