import type { AnyImpl, AnyTrait } from "../../trait.ts";
import type { AnyVal } from "../../val.ts";
import type { Invalid } from "./invalid.ts";
import type { Tagged } from "./tagged.ts";
import type { IsUnion } from "./union.ts";
import type { Intersected, Validate } from "./validate.ts";

/** The check on the record type a `ValRecord` is declared from. */
// Read through `infer`, because a constraint that passes `R` itself to a conditional is circular.
export type CheckedRecord<R> = [R] extends [infer X]
  ? IsUnion<X> extends true
    ? Invalid<"a record is declared from one record type, not a union">
    : // `keyof` hides a call signature, as in `{ (): void; [key: string]: number }`, and the
      // brand of a Val or a Trait.
      // oxlint-disable-next-line no-unsafe-function-type
      [X] extends [Function]
      ? Invalid<"functions are not allowed">
      : [X] extends [AnyVal | AnyTrait | AnyImpl]
        ? Invalid<"a record is declared from a record type, not a Val or a Trait">
        : HasIndexAlone<X> extends true
          ? // TypeScript has dropped the value under a key Val that holds a literal.
            unknown extends RecordKey<keyof X & string>
            ? RecordValue<X[keyof X]> extends Invalid<string>
              ? RecordValue<X[keyof X]>
              : // Under the keys, so the constraint compares the value, not the record, with it.
                { [K in keyof X]: RecordValue<X[keyof X]> }
            : RecordKey<keyof X & string>
          : Invalid<"a record type needs an index signature with string keys, as in `{ [key: string]: V }`; for listed keys, declare a Val">
  : never;

// `keyof` hides a listed key that an index signature beside it matches, so `ListedKeys` reads those.
// A string index signature has `string | number` as its `keyof`.
type HasIndexAlone<X> = [ListedKeys<X>] extends [never]
  ? string extends keyof X
    ? true
    : [keyof X] extends [never]
      ? false
      : [keyof X] extends [string]
        ? true
        : false
  : false;

// The keys of `X` but its index signatures. A `symbol` one stays.
export type ListedKeys<X> = keyof {
  [
    K in keyof X as K extends string
      ? Pattern<K> extends true
        ? never
        : K
      : number extends K
        ? never
        : K
  ]: 1;
};

/**
 * What a `ValRecord`'s key may be: `string`, a pattern such as `` `x-${string}` ``, or a Val
 * holding one. It cannot be a string intersected with an object type, or a literal. For literal
 * keys, declare a Val with a field for each.
 */
export type RecordKey<K> = [K] extends [infer X]
  ? [Tagged<X>] extends [never]
    ? false extends Patterns<X>
      ? Invalid<"a record's keys cannot be literals; declare a Val with a field for each key">
      : unknown
    : Invalid<Intersected>
  : never;

/**
 * What a `ValRecord`'s value may be: any payload type. `undefined` is not one, since a key
 * holding it would still be listed. Leave the key out instead.
 */
export type RecordValue<V> = [V] extends [infer X]
  ? unknown extends X
    ? Invalid<"`any` and `unknown` are not plain values; write the type">
    : undefined extends X
      ? Invalid<"a record's value cannot be undefined; leave the key out">
      : [X] extends [Validate<X, false>]
        ? unknown
        : Validate<X, false>
  : never;

// Distributes, because one literal is enough to reject the key. A mapped type drops a literal
// intersected with a brand, and `Record<string, 2>` fits only the empty object type left.
type Patterns<K> = K extends string
  ? Record<string, 2> extends Record<K, 1>
    ? false
    : Pattern<K>
  : never;

/** Whether no member of `K` is a literal, so that `{}` fits a `Record` keyed by it. */
type Pattern<K extends string> = {} extends Record<K, 1> ? true : false;
