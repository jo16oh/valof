import type { Omission } from "../../dual/index.ts";
import type { FinalMark, Members, Self } from "../../trait.ts";
import type { AnyVal, Invalid, IsUnion, Reserved } from "../../val.ts";

export type AnyMembers<M> = { [K in keyof M]-?: 0 extends 1 & M[K] ? K : never }[keyof M];

export type OneMembers<M, Shape> = [M] extends [infer X extends Members]
  ? IsUnion<X> extends true
    ? Invalid<"a trait's members must be one object type, not a union">
    : Declarable<Shape, X>
  : Members;

// The search stops at five levels, the parameter or return type itself being the first. Without the
// bound, a type that refers to itself, such as `Promise` or a linked list, makes it fail with TS2615.
// Self inside more than four nested types is missed.
type HasSelf<T, Depth extends unknown[] = []> = Depth["length"] extends 5
  ? false
  : true extends (T extends unknown ? HasSelfBranch<T, [...Depth, unknown]> : never)
    ? true
    : false;

// A `PromiseLike` is unwrapped rather than searched. Searched through `then`, its `T` appears at the
// callback's parameter, two levels deeper than the unwrapped `T`, so the depth bound reaches two
// fewer levels inside it.
//
// `any` is not `Self`. Without the check, a member returning `Map` is rejected because of
// the `thisArg?: any` parameter of `forEach`.
type HasSelfBranch<T, Depth extends unknown[]> = 0 extends 1 & T
  ? false
  : [T] extends [Self]
    ? true
    : T extends AnyVal
      ? false
      : T extends PromiseLike<infer U>
        ? HasSelf<U, Depth>
        : T extends (...args: infer A) => infer R
          ? true extends HasSelf<R, Depth> | { [I in keyof A]: HasSelf<A[I], Depth> }[number]
            ? true
            : false
          : T extends readonly unknown[]
            ? true extends { [I in keyof T]: HasSelf<T[I], Depth> }[number]
              ? true
              : false
            : T extends object
              ? true extends { [K in keyof T]: HasSelf<T[K], Depth> }[keyof T]
                ? true
                : false
              : false;

/**
 * Rejects a member a Val could not carry: one with `Self` in a parameter after the first, one
 * returning `Self`, and one named after something the library reserves, the trait's own `dyn` included.
 *
 * What wants to return a `Self` is a constructor, and a trait has no brand to seal with. Take
 * the field out through a member instead.
 *
 * Taken over the shape rather than the trait, so `Trait` can read it while defining
 * itself. Every check here reads the declaration alone, which is what lets it live in the verdict.
 */
export type Declarable<Shape, M extends Members> = {
  // `any` satisfies the shape's own constraint, so the members report it.
  [K in keyof M]: 0 extends 1 & Shape
    ? Invalid<"a trait's shape cannot be `any` or `never`; write its fields">
    : string extends K
      ? Invalid<"a trait lists its members by name; write each one">
      : K extends "value"
        ? Invalid<"a trait member cannot take `value`, which a box reads its value through">
        : K extends Reserved
          ? Invalid<"a trait member cannot take a name the library reserves">
          : K extends symbol
            ? Invalid<"a trait member's name must be a string">
            : Record<never, never> extends Pick<M, K>
              ? Invalid<"a trait member cannot be optional; declare it required">
              : M[K] extends (self: infer S, ...args: infer A) => infer R
                ? [Self] extends [S]
                  ? true extends { [I in keyof A]: HasSelf<A[I]> }[number]
                    ? Invalid<"Self can only be a member's first parameter">
                    : HasSelf<R> extends true
                      ? Invalid<"a trait member cannot return Self">
                      : Omission<M[K]> extends string
                        ? Invalid<Omission<M[K]> & string>
                        : // `infer` reads a generic member with its type parameters filled in, which
                          // the member itself does not accept back.
                          [((self: S, ...args: A) => R) & { readonly [FinalMark]: true }] extends [
                              M[K] & { readonly [FinalMark]: true },
                            ]
                          ? M[K]
                          : Invalid<"a trait member cannot be generic, because a box gives each member one signature">
                  : Invalid<"a trait member must take `Self` as its first parameter">
                : M[K];
};
