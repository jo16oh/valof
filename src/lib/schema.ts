import { development } from "./env.ts";

/** A problem a schema reports, as Standard Schema declares it. */
export interface SchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

/**
 * What a seal from {@link withSchema} returns without a second argument: the Val as `value`, or what
 * the schema reports as `issues`.
 */
export type SchemaResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly SchemaIssue[] };

// The part of `StandardSchemaV1` that valof reads, copied so that valof has no dependency.
export interface Schema<T> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => SchemaResult<unknown> | Promise<SchemaResult<unknown>>;
    // Inferred as both the input and the output, so a schema that changes a type to an unrelated one is
    // rejected.
    readonly types?: { readonly input: T; readonly output: T } | undefined;
  };
}

// The seal's parameter: as wide as `implSeal` allows, so a caller can pass a value from outside.
// `0 extends 1 & T` detects `any`.
export type SchemaInput<T> = 0 extends 1 & T
  ? Record<string, unknown>
  : [T] extends [readonly unknown[]]
    ? readonly unknown[]
    : [T] extends [string | number | bigint | boolean]
      ? Widened<T>
      : Record<string, unknown>;

// A literal widens to its primitive. It distributes, so `string | number` stays both.
type Widened<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends bigint
      ? bigint
      : boolean;

/**
 * Builds a seal for `.implSeal` that checks the input with a Standard Schema and seals the input,
 * not the schema's output.
 *
 * ```ts
 * const User = Val.companion<User>().implSeal(withSchema(UserSchema)).build();
 * User.seal(input); // { value: User } | { issues: readonly SchemaIssue[] }
 * ```
 *
 * The second argument converts that result into your own type, which `seal` and `patch` then return.
 *
 * The output is ignored, so a transform does not change the value. Normalize before sealing. A transform
 * such as `string.numeric.parse`, from one type to an unrelated one, is a type error. The schema must be synchronous. The seal throws a
 * `TypeError` where the schema returns a promise.
 */
export function withSchema<T>(
  schema: Schema<T>,
): <V>(input: SchemaInput<NoInfer<T>>, seal: (payload: NoInfer<T>) => V) => SchemaResult<V>;
export function withSchema<T, V, R>(
  schema: Schema<T>,
  to: (result: SchemaResult<V>) => R,
): (input: SchemaInput<NoInfer<T>>, seal: (payload: NoInfer<T>) => V) => R;
export function withSchema(
  schema: Schema<unknown>,
  to?: (result: SchemaResult<unknown>) => unknown,
): unknown {
  return (input: unknown, seal: (payload: never) => unknown) => {
    const checked = schema["~standard"].validate(input);
    // A thenable has no `issues`, so an input it rejects would pass.
    if ("then" in checked) {
      throw new TypeError(development ? "the schema must be synchronous" : undefined);
    }

    const result = checked.issues ? { issues: checked.issues } : { value: seal(input as never) };
    return to ? to(result) : result;
  };
}
