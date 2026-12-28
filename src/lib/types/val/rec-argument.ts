import type { EnumPhantom } from "../../enum.ts";
import type { AnyImpl, LooseTrait } from "../../trait.ts";
import type { Invalid, IsUnion, Phantom } from "../../val.ts";

// What `Rec` constrains its argument with. `equals` cannot tell two Vals in one field apart.
// It compares names, not `AnyVal`. A Val whose declaration is broken does not extend `AnyVal`, and
// would get a second error here.
export type RecArgument<V> = [Several<V>] extends [true]
  ? Invalid<"a `Rec` references one Val or enum; declare an Enum">
  : unknown;

// Without the test for `never`, `Rec<T>` in a generic alias is rejected.
type Several<V> = [V] extends [never] ? false : IsUnion<NameIn<V>>;

// Labelled by kind, since a Val may take an enum's name as its brand. The label also keeps a brand that
// is a union, which has an error of its own, from counting as two. A trait and an `Impl` hold any
// Val that implements them, so each counts as two.
type NameIn<V> =
  V extends EnumPhantom<infer K, unknown, unknown, unknown, unknown, unknown>
    ? { enum: K }
    : V extends Phantom<infer B, unknown>
      ? [B]
      : V extends AnyImpl | LooseTrait
        ? 0 | 1
        : never;
