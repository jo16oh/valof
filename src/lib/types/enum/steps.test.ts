import { expectTypeOf, test } from "vite-plus/test";

import type { Enum, Self, Trait } from "../../index.ts";
import type { Invalid } from "../../val.ts";
import type { Unclaimed, Ungated, UnionTakes } from "./steps.ts";

type Named = Trait<"Named", { name: string }, { greet: (self: Self) => string }>;
type Sized = Trait<"Sized", { size: number }, { big: (self: Self) => boolean }>;
type Other = Trait<"Other", { x: 1 }, { other: (self: Self) => string }>;
type Shape = Enum<"Shape", { Circle: { r: number } & Sized; Square: { side: number } }, Named>;

test("`UnionTakes` tells a trait a variant declares from one that nothing declares", () => {
  type Members = Record<never, never>;
  expectTypeOf<UnionTakes<Shape, Named, Members, "ok">>().toEqualTypeOf<"ok">();
  expectTypeOf<
    UnionTakes<Shape, Sized, Members, "ok">
  >().toEqualTypeOf<"a variant declares this trait, so it implements the trait itself">();
  expectTypeOf<
    UnionTakes<Shape, Other, Members, "ok">
  >().toEqualTypeOf<"the type does not declare this trait">();
});

test("`Unclaimed` tells a name a trait answers to from one an earlier step registered", () => {
  type Check = Unclaimed<Shape, { greet: unknown; area: unknown; free: unknown }, "area">;
  expectTypeOf<Check["greet"]>().toEqualTypeOf<
    Invalid<"a trait the enum declares answers to this name">
  >();
  expectTypeOf<Check["area"]>().toEqualTypeOf<Invalid<"this name is already taken">>();
  expectTypeOf<Check["free"]>().toBeUnknown();
});

test("`Ungated` rejects a plugin that registers a seal or a `create`", () => {
  type Fault =
    Invalid<"an enum has no seal or `create` of its own; apply this plugin to a variant">;
  expectTypeOf<Ungated<"members">>().toBeUnknown();
  expectTypeOf<Ungated<"members" | "implSeal">>().toEqualTypeOf<Fault>();
  expectTypeOf<Ungated<"implCreate">>().toEqualTypeOf<Fault>();
});
