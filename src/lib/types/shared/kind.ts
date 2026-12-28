import type { TagPhantom } from "../../enum.ts";
import type { AnyImpl, AnyTrait } from "../../trait.ts";
import type { AnyVal, Collection, Invalid, Primitive, Rec, Refused, Tagged } from "../../val.ts";

// The kind of each member of `T`, which the payload rules and the declaration checks branch on.
// `UserId | null` gives `"val" | "primitive"`: a Val holding a primitive extends `Primitive` too,
// and is a `"val"`.
// `kindOf<T>` in the constraint of `T` itself is circular (TS2313). Read `T` through `infer` first.
export type kindOf<T> = 0 extends 1 & T
  ? "any"
  : [T] extends [never]
    ? "never"
    : unknown extends T
      ? "unknown"
      : // `T extends unknown` distributes over a union. `IsRec<T> extends true` alone does not.
        T extends unknown
        ? IsRec<T> extends true
          ? "rec"
          : T extends AnyVal
            ? "val"
            : T extends Collection
              ? "collection"
              : T extends AnyImpl
                ? "impl"
                : T extends AnyTrait
                  ? "trait"
                  : T extends Invalid<string>
                    ? "invalid"
                    : T extends Refused<string>
                      ? "refused"
                      : T extends Primitive
                        ? [Tagged<T>] extends [never]
                          ? "primitive"
                          : "tagged"
                        : T extends ReadonlyArray<unknown>
                          ? "array"
                          : // oxlint-disable-next-line no-unsafe-function-type
                            T extends Function
                            ? "function"
                            : T extends object
                              ? T extends TagPhantom<string>
                                ? "tag"
                                : "object"
                              : "other"
        : never;

/**
 * Tests for the key alone. Comparing `Rec<Tree>` against `Rec<unknown>` reads the type argument,
 * and that is the resolution `Rec` exists to defer.
 */
// Not `keyof T`, which stays unresolved for `` `x${string}` & {} ``.
export type IsRec<T> = [T] extends [HasRecKey]
  ? [T] extends [never]
    ? false
    : // `any` is not a `Rec`.
      unknown extends T
      ? false
      : true
  : false;

// Named, because an inline mapped type is instantiated for each `T`.
type HasRecKey = { readonly [K in keyof Rec<unknown>]: unknown };
