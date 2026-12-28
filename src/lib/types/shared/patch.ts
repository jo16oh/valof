import type { AnyVal, Primitive } from "../../val.ts";
import type { Invalid } from "./invalid.ts";
import type { Homomorphic, ReadonlyKey, Same } from "./same.ts";

/**
 * The recipe `patch` takes: a function that assigns to a {@link Draft} of the payload.
 *
 * `(d) => { d.name = "b"; d.street.no = 2; }` sets two fields and leaves the rest. Only an
 * assignment changes the value, and each one is checked against its field's type.
 *
 * Internal: a recipe goes inline in the `patch` call, where its type is inferred.
 */
export type Patch<T> = [T] extends [AnyVal]
  ? [T] extends [never]
    ? never
    : 0 extends 1 & T
      ? Recipe<T>
      : Invalid<"`Patch` takes a payload; write `Patch<SeedOf<V>>`">
  : Recipe<T>;

// `never` for an array or a primitive, which `patch` leaves out.
type Recipe<T> = T extends object
  ? T extends ReadonlyArray<unknown> | AnyVal
    ? never
    : (draft: Draft<T>) => void
  : never;

/**
 * The payload a {@link Patch} recipe assigns to. A plain object field is a draft too. A Val and an
 * array are read-only: assign a new one, built by its own constructor or `patch`.
 *
 * The draft stands for the value only while the recipe runs. Inside it, a draft is not the node
 * it stands for, so `d.street === value.street` is false.
 */
export type Draft<T> = { -readonly [K in keyof T]: Drafted<T[K]> };

// The draft `D` with the keys `X` read-only, for `Unpatchable`. They come from the payload `T`,
// because an object in the draft is writable.
type Held<D, T, X extends keyof T> = [X] extends [never]
  ? D
  : { [K in Exclude<keyof D, X>]: D[K] } & { readonly [K in X]: T[K] };

/** The draft without the keys `X`, as a plugin's state holds it, or `undefined` as it is. */
export type Without<D, X> = [X] extends [never]
  ? D
  : [D] extends [undefined]
    ? D
    : Omit<D, X & string>;

// `string & {}` extends `object`, so a primitive is tested first.
type Drafted<T> = T extends AnyVal | Primitive | ReadonlyArray<unknown>
  ? T
  : T extends object
    ? Draft<T>
    : T;

/**
 * `patch`, data-first and data-last. The recipe is a type parameter so its return type can be
 * read: an async recipe would write to its draft after `patch` returned.
 */
// The `infer` reads `Patch<T>`, without `X`. A conditional with an `infer` that depends on a step's
// type parameter, as `X` does under `option`, compares different from its own declaration.
export type PatchFn<V, R, T, X extends keyof T> =
  Patch<T> extends (draft: infer D) => void ? PatchBy<V, R, Held<D, T, X>> : never;

type PatchBy<V, R, D> = {
  <F extends (draft: D) => void>(recipe: F & Sync<F> & Drafts<F, D>): (self: V) => R;
  <F extends (draft: D) => void>(value: V, recipe: F & Sync<F> & Drafts<F, D>): R;
};

// `never` is a recipe that only throws, and `any` fits `void` too.
export type Sync<F> = F extends (...args: never[]) => infer T
  ? [T] extends [void]
    ? unknown
    : [T] extends [PromiseLike<unknown>]
      ? Invalid<"a recipe runs synchronously: await before `patch`, not inside the recipe">
      : Invalid<"a recipe assigns to its draft and returns nothing">
  : unknown;

// A parameter typed with a key the draft lacks, or with a key made writable or optional, would let
// the recipe write keys the draft does not allow: the tag, an `Unpatchable` key, a nested Val. Each
// member of a union is checked. One holding at least one of the draft's keys, each as the draft has
// it or read-only, fits.
export type Drafts<F, D> = F extends (...args: infer A) => unknown
  ? A extends [infer P, ...unknown[]]
    ? true extends Mismatch<P, D>
      ? Invalid<"a recipe's parameter is the draft; leave its type to inference">
      : unknown
    : unknown
  : unknown;

// Distributes over a union, so each member is compared on its own.
// A key the parameter keeps read-only is compared as read-only, since the recipe then writes less.
// A parameter with no key of the draft reaches no field, so it is rejected. An empty payload's
// draft has an index signature and no field to write, so it takes any parameter.
type Mismatch<P, D> = string extends keyof D
  ? never
  : P extends unknown
    ? [keyof P & keyof D] extends [never]
      ? true
      : Same<Homomorphic<P>, Pick<D, keyof P & keyof D>> extends true
        ? never
        : Same<Homomorphic<P>, Homomorphic<AsRead<Pick<D, keyof P & keyof D>, P>>> extends true
          ? never
          : true
    : never;

type AsRead<D, P> = {
  [K in keyof D as K extends ReadOnly<P> ? never : K]: D[K];
} & { readonly [K in keyof D as K extends ReadOnly<P> ? K : never]: D[K] };

type ReadOnly<P> = { [K in keyof P]: ReadonlyKey<P, K> extends true ? K : never }[keyof P];
