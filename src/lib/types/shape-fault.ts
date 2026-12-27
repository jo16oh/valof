import type { AnyImpl, AnyTrait } from "../trait.ts";
import type { AnyVal, IsRec } from "../val.ts";
import type { kindOf } from "./kind.ts";

// Why `S` cannot be a trait's shape, or `never`. The payload rules apply to a shape too. The callers
// check them, through `Checked`.
export type ShapeFault<S> = [kindOf<S>] extends ["object" | "primitive"]
  ? never
  : [kindOf<S>] extends ["any" | "never"]
    ? "a trait's shape cannot be `any` or `never`; write its fields"
    : // A type can be of two kinds at once, and this order picks the message. A Val that declares a
      // trait extends the trait's `Impl` too.
      [S] extends [AnyImpl]
      ? "a trait's shape cannot be an `Impl`; write its fields"
      : [S] extends [AnyTrait]
        ? "a trait's shape cannot be a trait; write its fields"
        : [S] extends [AnyVal]
          ? "a trait's shape cannot be a Val or an enum; write its fields"
          : IsRec<S> extends true
            ? "a trait's shape cannot be a `Rec`; write its fields"
            : [S] extends [ReadonlyArray<unknown>]
              ? "a trait's shape must be a record of fields or a primitive"
              : never;
