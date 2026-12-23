// `Val.Record`, so a bundler drops it where nothing reads it.
import type { OneLiteral, RecordOf, RecordValue, UncheckedVal } from "../val.ts";

export { recordCompanion as companion } from "../val.ts";

/**
 * A {@link ValRecord} declared from the type of a plain record, such as what a schema infers:
 * `Val.Record.From<"Prices", typeof PricesSchema.infer>`. It is `Val.Record<"Prices", K, V>`, with
 * the keys and values of that type.
 */
export type From<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends Readonly<Record<string, unknown>> & CheckedValues<R>,
  // `ValRecord` constrains its key, which TypeScript cannot check for `keyof R`.
> = UncheckedVal<B, RecordOf<keyof R & string, Values<R>>>;

// A schema may type each key of a record as optional.
type Values<R> = Exclude<R[keyof R], undefined>;

// Read through `infer`, because a constraint that passes `R` itself to a conditional is circular.
type CheckedValues<R> = [R] extends [infer X] ? RecordValue<Values<X>> : never;
