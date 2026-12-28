import type { AnyVal, Homomorphic, Primitive, Same } from "../../val.ts";

// `true` where `P` has a key that `S` lacks or a writable key, at any depth. Assignability alone
// accepts `{ a: 1; b?: 2 }` for `{ a: 1 }`, and ignores `readonly`. Each member of a union `P` is
// compared with its counterparts in `S`, because the keys of all of `S` together would accept a key
// of one member added to another. The Vals in `P` have to be the ones in `S`, because assignability
// accepts `City & { readonly at: { x: number } }` for a `City` whose `x` is read-only. `any` is
// accepted.
export type mismatched<P, S, Seen = never> = 0 extends 1 & P
  ? never
  : P extends Primitive | undefined
    ? P extends AnyVal
      ? Same<P, Extract<S, AnyVal>> extends true
        ? never
        : true
      : never
    : [Exclude<S, Primitive | undefined>] extends [never]
      ? true
      : mismatchedIn<
          P,
          fittingIn<Exclude<S, Primitive | undefined>, P>,
          Exclude<S, Primitive | undefined>,
          Seen
        >;

// The members of `S` that are assignable to `P`. There is more than one where `P` merges them, as
// `{ k: "a" | "b" }` does.
type fittingIn<S, P> = S extends P ? S : never;

// Where `P` is narrower than a member of `S` (no member of `S` is assignable to `P`), check `P`
// against each member of `S` individually so keys from different members cannot mix.
type matchesMember<P, S, Seen> = S extends unknown
  ? [P, keyOf<P>] extends [S, keyOf<S>]
    ? [S] extends [AnyVal]
      ? Same<P, S>
      : (<T>() => T extends [P, S] ? 1 : 2) extends Seen
        ? true
        : [
              | writable<P>
              | {
                  [K in entryOf<S>]: mismatched<
                    valueIn<P, K>,
                    valueIn<S, K>,
                    Seen | compared<P, S>
                  >;
                }[entryOf<S>],
            ] extends [never]
          ? true
          : never
    : never
  : never;

// `keyOf<F>` gives the keys that every counterpart has. The counterparts have to accept `P` too,
// since one can declare a key that is optional in `P`. A one-element `[P] extends [F]` would make a
// builder's emitted declaration differ from its source.
//
// `Seen` holds each pair of `P` and `F` already compared, so the comparison ends for a payload that
// references itself without `Rec`. Each is held as a function type, which TypeScript compares by
// identity. The function type is written out twice, because with an alias TypeScript would compare
// by assignability, and miss an optional key.
type mismatchedIn<P, F, S, Seen> = [P, keyOf<P>] extends [F, keyOf<F>]
  ? [F] extends [AnyVal]
    ? Same<P, F> extends true
      ? never
      : true
    : (<T>() => T extends [P, F] ? 1 : 2) extends Seen
      ? never
      : | writable<P>
        | {
            [K in entryOf<F>]: mismatched<valueIn<P, K>, valueIn<F, K>, Seen | compared<P, F>>;
          }[entryOf<F>]
  : [F] extends [never]
    ? true extends matchesMember<P, S, Seen>
      ? never
      : true
    : true;

// An array is left out, because TypeScript can treat a deeply nested array as identical to the
// arrays inside it, as with `A<A<A<A<A<T>>>>>` where `A<T>` is `readonly T[]`.
type compared<P, S> = P extends readonly unknown[] ? never : <T>() => T extends [P, S] ? 1 : 2;

// `true` where `P` has a writable key. `SealImpl` rejects a writable array. `Homomorphic` keeps a
// named key beside an index signature, which `keyof` leaves out.
type writable<P> = P extends readonly unknown[]
  ? never
  : Same<Homomorphic<P>, Readonly<P>> extends true
    ? never
    : true;

// The keys to compare values under: an object's, a tuple's positions, or `number` for an array.
type entryOf<S> = S extends readonly unknown[]
  ? number extends S["length"]
    ? number
    : keyof S & `${number}`
  : keyof S;

// For a string index signature, `keyof` gives `string | number`, or `string` alone where a mapped
// type declares it, so `number` is added to both.
type keyOf<T> = string extends keyof T ? keyof T | number : keyof T;
type valueIn<T, K> = K extends keyof T ? T[K] : never;
