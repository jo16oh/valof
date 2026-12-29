import { Trait, Val, type Self } from "valof";

type Counted = Trait<"Counted", Record<never, never>, { count: (self: Self) => number }>;
export type Tags = Val.Record<"Tags", { [tag: string]: true }, Counted>;
export type Inline = Val.Record<
  "Inline",
  { [tag: string]: true },
  Trait<"Counted", Record<never, never>, { count: (self: Self) => number }>
>;
