// `Val.Record`, so a bundler drops it where nothing reads it.
import type {
  Invalid,
  IsUnion,
  OneLiteral,
  Pattern,
  RecordKey,
  RecordOf,
  RecordValue,
  UncheckedVal,
} from "../val.ts";

export { recordCompanion as companion } from "../val.ts";

/**
 * A `Val.Record` declared from a record type with an index signature, such as what a schema of a
 * record infers: `Val.Record.From<"Prices", typeof PricesSchema.infer>`. It is
 * `Val.Record<"Prices", K, V>`, with the keys and values of that type. A type whose keys are all
 * listed, or a union, is a type error.
 */
export type From<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends Readonly<Record<string, unknown>> & CheckedRecord<R>,
  // Not built through `ValRecord`, because TypeScript cannot check `keyof R` against its key
  // constraint.
> = UncheckedVal<B, RecordOf<keyof R & string, R[keyof R]>>;

// Read through `infer`, because a constraint that passes `R` itself to a conditional is circular.
type CheckedRecord<R> = [R] extends [infer X]
  ? IsUnion<X> extends true
    ? Invalid<"a record is declared from one record type, not a union">
    : HasIndexAlone<X> extends true
      ? RecordKey<keyof X & string> & RecordValue<X[keyof X]>
      : Invalid<"declare `From` with a record type whose string keys are an index signature; for listed keys, write `Val.Record`">
  : never;

// A string index signature has `string | number` as its `keyof`, which hides any key listed beside
// it, so such a type is accepted. With any other `keyof`, a listed key shows up in it as a key that is
// not a pattern.
type HasIndexAlone<X> = string extends keyof X
  ? true
  : [keyof X] extends [never]
    ? false
    : [keyof X] extends [string]
      ? false extends Patterns<keyof X & string>
        ? false
        : true
      : false;

type Patterns<K extends string> = K extends unknown ? Pattern<K> : never;
