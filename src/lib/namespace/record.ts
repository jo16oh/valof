// `Val.Record`, so a bundler drops it where nothing reads it.
import type { CheckedRecord, OneLiteral, RecordOf, UncheckedVal } from "../val.ts";

export { recordCompanion as companion } from "../val.ts";

/**
 * A `Val.Record` declared from a record type with an index signature, such as what a schema of a
 * record infers: `Val.Record.From<"Prices", typeof PricesSchema.infer>`. It is
 * `Val.Record<"Prices", K, V>`, with the keys and values of that type. A type with listed keys, or
 * a union, is a type error.
 */
export type From<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends Readonly<Record<string, unknown>> & CheckedRecord<R>,
  // Not built through `ValRecord`, because TypeScript cannot check `keyof R` against its key
  // constraint.
> = UncheckedVal<B, RecordOf<keyof R & string, R[keyof R]>>;
