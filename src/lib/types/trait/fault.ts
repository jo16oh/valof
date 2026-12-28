import type { IsUnion } from "../../val.ts";
import type { kindOf } from "../shared/kind.ts";

// Why `S` cannot be a trait's shape, or `never`. The payload rules apply to a shape too. The callers
// check them, through `Checked`.
export type ShapeFault<S> =
  // `kindOf` is `any` where `S` is a name that TypeScript cannot find. That error is enough, and a
  // fault would add more at the trait's companion. Without the brackets, the test gives `any`.
  [0] extends [1 & kindOf<S>]
    ? never
    : // An error would print `ShapeFault<…>` in place of a union of messages.
      IsUnion<ByKind[kindOf<S>]> extends true
      ? NotRecord
      : ByKind[kindOf<S>];

type NotRecord = "a trait's shape must be a record of fields or a primitive";

type ByKind = {
  any: "a trait's shape cannot be `any` or `never`; write its fields";
  never: "a trait's shape cannot be `any` or `never`; write its fields";
  val: "a trait's shape cannot be a Val or an enum; write its fields";
  rec: "a trait's shape cannot be a `Rec`; write its fields";
  impl: "a trait's shape cannot be an `Impl`; write its fields";
  trait: "a trait's shape cannot be a trait; write its fields";
  array: NotRecord;
  object: never;
  primitive: never;
  // Only `Val.Record` declares a collection.
  collection: never;
  // The payload rules report these.
  tagged: never;
  tag: never;
  unknown: never;
  function: never;
  invalid: never;
  refused: never;
  other: never;
};
