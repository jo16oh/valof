import type { AnyImpl, AnyTrait } from "../trait.ts";
import type { IsUnion } from "../val.ts";
import type { kindOf } from "./kind.ts";

// Why `S` cannot be a trait's shape, or `never`. The payload rules apply to a shape too. The callers
// check them, through `Checked`.
export type ShapeFault<S> =
  // `kindOf` is `any` where `S` is a name that TypeScript cannot find. That error is enough, and a
  // fault would add more at the trait's companion. Without the brackets, the test gives `any`.
  [0] extends [1 & kindOf<S>]
    ? never
    : // An error would print `ShapeFault<…>` in place of a union of messages.
      IsUnion<ByKind<S>[kindOf<S>]> extends true
      ? NotRecord
      : ByKind<S>[kindOf<S>];

type NotRecord = "a trait's shape must be a record of fields or a primitive";

type ByKind<S> = {
  any: "a trait's shape cannot be `any` or `never`; write its fields";
  never: "a trait's shape cannot be `any` or `never`; write its fields";
  val: "a trait's shape cannot be a Val or an enum; write its fields";
  rec: "a trait's shape cannot be a `Rec`; write its fields";
  impl: "a trait's shape cannot be an `Impl`; write its fields";
  trait: "a trait's shape cannot be a trait; write its fields";
  array: NotRecord;
  // The payload rules miss the array in `string[] & RecordOf<string, number>`, and an `Impl` or a
  // trait in its place.
  collection: [S] extends [ReadonlyArray<unknown> | AnyImpl | AnyTrait] ? NotRecord : never;
  object: never;
  primitive: never;
  // The payload rules report these.
  tagged: never;
  tag: never;
  unknown: never;
  function: never;
  invalid: never;
  refused: never;
  other: never;
};
