import { describe, expectTypeOf, test } from "vite-plus/test";

import type { SeedOf, Val } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { Draft, Drafts, Patch, PatchFn, Sync } from "./patch.ts";

type User = Val<"User", { id: string; name: string; age: number }>;
type Fields = Draft<SeedOf<User>>;

test("`Patch` takes a payload, not a Val", () => {
  type Fault = Invalid<"`Patch` takes a payload; write `Patch<SeedOf<V>>`">;
  expectTypeOf<Patch<User>>().toEqualTypeOf<Fault>();
  // `never` and `any` satisfy the check for a Val, and keep what they gave before it.
  expectTypeOf<Patch<never>>().toBeNever();
  // oxlint-disable-next-line no-explicit-any -- the case under test
  expectTypeOf<Patch<any>>().toEqualTypeOf<(draft: Draft<any>) => void>();
});

test("`Sync` tells an async recipe from one that returns a value", () => {
  expectTypeOf<Sync<(draft: Fields) => Promise<void>>>().toEqualTypeOf<
    Invalid<"a recipe runs synchronously: await before `patch`, not inside the recipe">
  >();
  expectTypeOf<Sync<(draft: Fields) => Fields>>().toEqualTypeOf<
    Invalid<"a recipe assigns to its draft and returns nothing">
  >();
});

test("`PatchFn` rejects an async recipe in the data-last form", () => {
  const patch: PatchFn<User, User, SeedOf<User>, never> = null!;
  type Call = () => (self: User) => User;
  expectTypeOf(() => patch((d) => void (d.name = "b"))).toEqualTypeOf<Call>();
  // @ts-expect-error a recipe runs synchronously
  expectTypeOf(() => patch(async (d) => void (d.name = "b"))).toBeFunction();
});

describe("Drafts", () => {
  type Taking<P> = Drafts<(draft: P) => void, Fields>;
  type Fault = Invalid<"a recipe's parameter is the draft; leave its type to inference">;

  test("a parameter may hold some of the draft's keys, each read-only or not", () => {
    expectTypeOf<Taking<{ name: string; age: number }>>().toBeUnknown();
    expectTypeOf<Taking<{ readonly name: string; age: number }>>().toBeUnknown();
  });

  test("a parameter that would let the recipe write what the draft does not allow is reported", () => {
    expectTypeOf<Taking<{ name: string; email: string }>>().toEqualTypeOf<Fault>();
    expectTypeOf<Taking<{ readonly name: string; age?: number }>>().toEqualTypeOf<Fault>();
  });
});
