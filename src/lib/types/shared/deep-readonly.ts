import type { PhantomBrand, RecKey } from "../../keys.ts";
import type { AnyVal, Collection, Phantom, Primitive, RecordOf } from "../../val.ts";
import type { IsRec } from "./kind.ts";

/**
 * A `Rec` opens to the Val it references. `Arg` marks an argument position, where an empty
 * object is narrowed to {@link EmptyField}.
 */
// Not `Rec<infer V>`, which checks `V` against the constraint of `Rec`, and resolves the type still
// being declared.
export type DeepReadonly<T, Arg extends Position = false> =
  IsRec<T> extends true
    ? T extends { readonly [RecKey]: infer V }
      ? V
      : T
    : DeepReadonlyValue<T, Arg>;

/** Not an argument, the payload an argument takes, or a part of that payload. */
type Position = boolean | "field";

/** The value of a `ValRecord`, or the payload its seal takes: an object keyed by its keys. */
type Collected<T, Inner extends Position> =
  T extends RecordOf<infer K, infer V>
    ? Inner extends false
      ? { readonly [P in K]?: DeepReadonly<V, Inner> }
      : // `?` would add `undefined` to the value.
        { readonly [P in K]: DeepReadonly<V, Inner> }
    : never;

/** What a `ValRecord`'s `fromEntries` takes, and its `create` function returns: entries. */
export type Gathered<T> =
  T extends RecordOf<infer K, infer V> ? Iterable<readonly [K, DeepReadonly<V, "field">]> : never;

/** Recursion stops at a nested Val, because it is already deep-readonly. */
type DeepReadonlyValue<
  T,
  Arg extends Position,
  Split = true,
  Inner extends Position = Arg extends false ? false : "field",
> = [T] extends [AnyVal]
  ? T
  : [Extract<T, Primitive>] extends [never]
    ? // The numeric key, not `[T] extends [ReadonlyArray<unknown>]`: that reads a property named
      // after an array member, `entries` or `values`, and a `Rec` in one would resolve the type
      // still being declared. Only an array has a numeric key.
      number extends keyof T
      ? number extends T["length" & keyof T]
        ? ReadonlyArray<DeepReadonly<T[number], Inner>>
        : { readonly [I in keyof T]: DeepReadonly<T[I], Inner> }
      : [T] extends [Collection]
        ? Collected<T, Inner>
        : [T] extends [object]
          ? [keyof T] extends [never]
            ? Arg extends true
              ? EmptyField | Phantom<string, EmptyField>
              : Arg extends "field"
                ? EmptyField
                : Record<never, never>
            : {
                // A union stops the walk one level short, so a `Rec` beside `undefined` would never
                // open. `undefined` is split off first.
                readonly [K in keyof T]:
                  | DeepReadonly<Exclude<T[K], undefined>, Inner>
                  | Extract<T[K], undefined>;
              } & (Arg extends "field" ? NotVal : unknown)
          : T
    : [T] extends [Primitive]
      ? T
      : Mixed<T, Arg, Split>;

/**
 * `null` or a primitive beside one other kind, which only a field can hold. The rest is not split
 * again, because comparing it over a type parameter never ends (TS2321).
 */
type Mixed<T, Arg extends Position, Split> = Split extends true ? MixedSplit<T, Arg> : T;

type MixedSplit<T, Arg extends Position> =
  | Extract<T, Primitive>
  | (IsRec<Exclude<T, Primitive>> extends true
      ? Exclude<T, Primitive> extends { readonly [RecKey]: infer V }
        ? V
        : never
      : DeepReadonlyValue<Exclude<T, Primitive>, Arg, false>);

/**
 * An empty object as an argument. `{}` takes every value but `null` and `undefined`. This rejects
 * a primitive, an array, a function, a promise and every class instance, which has no implicit
 * index signature. At the root an existing value is a class instance too, so the root also takes
 * a Val whose payload has no fields.
 */
export type EmptyField = { readonly [key: string]: never };

/**
 * Rejects a Val where a payload declares a plain object below the root. A Val declares the brand
 * key private, so it does not fit this public one.
 */
export type NotVal = { readonly [PhantomBrand]?: never };
