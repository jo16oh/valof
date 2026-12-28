/** Distributes, so each constituent is compared against the whole: they differ only in a union. */
// The whole is assignable to a constituent the others are assignable to, so that constituent gives
// `false` and the results together are `boolean`: `Dollar | { amount: number }`. `true extends`
// reads any `true` among them. Two objects can each be assignable to the other, as
// `{ a: number } | { a: number; b?: string }`, so the keys are compared too.
export type IsUnion<T, U = T> = true extends (
  T extends unknown
    ? [U] extends [T]
      ? [keyof T] extends [keyof U]
        ? false
        : true
      : true
    : false
)
  ? true
  : false;

/** `true` for one string literal, and `false` for a union, `string`, a template, `any` or `never`. */
// `{}` fits a record keyed by `string` or a template, and none keyed by a literal. The values are
// `never` because `{}` has the methods every object has, as `toString`.
export type IsOneLiteral<K extends string> = true extends
  | IsUnion<K>
  | (Record<never, never> extends Record<K, never> ? true : never)
  ? false
  : true;

/**
 * `string` for one string literal, and `Msg` otherwise. As a name's constraint, it reports the name
 * where the type is declared. `any` and `never` satisfy every constraint, so the verdict reports them.
 */
// Read through `infer`: a constraint that passes `K` itself to a conditional is circular (TS2313).
export type OneLiteral<K, Msg extends string> = [K] extends [infer X extends string]
  ? IsOneLiteral<X> extends true
    ? string
    : Msg
  : Msg;

// Distributes over the union to collect one parameter position per member, which infers as their
// intersection. A single trait is its own intersection, and so is `never`.
export type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never;
