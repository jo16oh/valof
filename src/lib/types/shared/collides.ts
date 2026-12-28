import type { AnyVal, Declared, Primitive } from "../../val.ts";
import type { kindOf } from "./kind.ts";

export type OptionalKeys<T> = {
  [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? K : never;
}[keyof T];

/** `true` where two constituents hold a value in common once each Val is read as its payload. */
export type Collides<N, A = N> = N extends unknown
  ? Exclude<A, N> extends infer O
    ? O extends unknown
      ? Overlaps<Erased<O>, Erased<N>>
      : never
    : never
  : never;

// `true` where the two hold a value in common, which `equals` cannot attribute to either. An enum
// is read variant by variant. Two arrays hold one unless both are tuples, since an empty array fits
// both. Two tuples are compared by the union of their elements. Two `Rec`s count as holding one,
// and a `Rec` beside anything else as holding none, since opening one is circular for a type that
// references itself.
type Overlaps<A, B> = A extends unknown ? (B extends unknown ? Meets<A, B> : never) : never;

type Meets<A, B> = [kindOf<A> | kindOf<B>] extends ["rec"]
  ? true
  : "rec" extends kindOf<A> | kindOf<B>
    ? never
    : Opens<A, B>;

type Opens<A, B> = [A, B] extends [Primitive, Primitive]
  ? [A & B] extends [never]
    ? never
    : true
  : [A, B] extends [infer X extends ReadonlyArray<unknown>, infer Y extends ReadonlyArray<unknown>]
    ? number extends X["length"] | Y["length"]
      ? true
      : Overlaps<X[number], Y[number]>
    : [A | B] extends [object]
      ? [Lacks<A, B> | Lacks<B, A> | Apart<A, B>] extends [never]
        ? true
        : never
      : never;

// A key `A` requires and `B` lacks.
type Lacks<A, B> = Exclude<keyof A, OptionalKeys<A> | keyof B>;

// A key that both contain and at least one requires, where the two value types hold no value in common.
type Apart<A, B> = {
  [K in keyof A & keyof B]-?: [K] extends [OptionalKeys<A> & OptionalKeys<B>]
    ? never
    : true extends Overlaps<A[K], B[K]>
      ? never
      : K;
}[keyof A & keyof B];

/** Each nested Val read as its payload. */
type Erased<T> = [T] extends [AnyVal]
  ? Erased<Declared<T>>
  : [T] extends [Primitive]
    ? T
    : { [K in keyof T]: Erased<T[K]> };
