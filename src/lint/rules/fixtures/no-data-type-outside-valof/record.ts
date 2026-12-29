import { Val, type Payload, type Self, type Trait } from "valof";

export type Prices = Val.Record<"Prices", { [key: string]: number }>;
export type Maybe = Val.Record<"Maybe", { [key: string]: number }> | null;

// Another library's `Record` is no Val, so it cannot use a payload type.
declare namespace Other {
  type Record<B extends string, R> = [B, R];
}
export type Shape = Payload<{ n: number }>;
export type Foreign = Other.Record<"Foreign", Shape>;

// A trait written in place, as the third type argument.
export type Inline = Val.Record<
  "Inline",
  { [tag: string]: true },
  Trait<"Counted", Record<never, never>, { count: (self: Self) => number }>
>;
