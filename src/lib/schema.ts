import { development } from "./env.ts";
import type {
  CompanionBuilderState,
  Creates,
  FromRaw,
  Nothing,
  Plugged,
  Put,
  CompanionBuilder,
} from "./plugin.ts";
import {
  adopt,
  equals,
  own,
  type AnyVal,
  type Invalid,
  type SeedOf,
  type Primitive,
} from "./val.ts";

/** A problem a schema reports, as Standard Schema declares it. */
export interface SchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

/**
 * What `seal` and `fromRaw` return without a second argument to {@link schema}: the Val as `value`,
 * or the problems as `issues`.
 */
export type SchemaResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly SchemaIssue[] };

// The part of `StandardSchemaV1` that valof reads, copied so that valof has no dependency.
export interface StandardSchema<I, O> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => SchemaResult<unknown> | Promise<SchemaResult<unknown>>;
    readonly types?: { readonly input: I; readonly output: O } | undefined;
  };
}

// The payload with mutable arrays, which a schema's input declares. A nested Val becomes the
// intersection of the Val and its payload, so a schema can take either.
export type Thawed<T> = T extends Primitive | undefined
  ? T
  : T extends AnyVal
    ? // Not `PayloadOf`, which adds `undefined` to a record's values.
      T & Thawed<SeedOf<T>>
    : // An array goes through `Array`, whose argument is deferred. The mapped type would resolve a
      // `Rec` in it without end.
      T extends readonly (infer E)[]
      ? E[] extends T
        ? Thawed<E>[]
        : { -readonly [K in keyof T]: Thawed<T[K]> }
      : { -readonly [K in keyof T]: Thawed<T[K]> };

// Checks that the schema's input accepts the payload, and that its output fits the payload.
// The payload of a record whose key is a Val or a pattern carries a mark that no output carries, so the output's keys
// and values are compared instead.
export type Fitting<P, I, O, K = never, V = never> = [Thawed<P>] extends [I]
  ? [O] extends [P]
    ? unknown
    : [K] extends [never]
      ? Invalid<"the schema's output does not fit the payload">
      : // Mapped, because an interface fits no index signature.
        [{ [P in keyof O]: O[P] }] extends [{ readonly [key: string]: V }]
        ? [KeysOf<O>] extends [K]
          ? unknown
          : Invalid<"the schema's output has keys that do not fit the record's key type">
        : Invalid<"the schema's output does not fit the payload">
  : Invalid<"the schema's input does not take the payload">;

// The keys of each member of a union, which `keyof` reduces to the common ones. An output with no
// key gives `0`, because it may hold any.
export type KeysOf<O> = O extends unknown
  ? [keyof O] extends [never]
    ? 0
    : Named<keyof O>
  : never;

/** A numeric key as the string it is at run time. */
type Named<K> = K extends number ? `${K}` : K;

export type SchemaPlugin<S extends CompanionBuilderState, I, O, R> = (
  builder: CompanionBuilder<S> & Fitting<S["payload"] | S["val"], I, O, S["key"], S["value"]>,
) => Plugged<
  Put<
    Nothing<S>,
    {
      sealed: R;
      create: Creates<(...args: S["args"]) => R>[S["kind"]];
      seal: (value: S["payload"]) => R;
      raw: FromRaw<I, R>;
      steps: "implSeal";
    }
  >
>;

/**
 * A plugin that gives a companion a seal and a `fromRaw` from a Standard Schema.
 *
 * ```ts
 * const User = Val.companion<User>().use(schema(UserSchema)).build();
 * User.seal(payload); // checks: an issue where the schema's output differs from the payload
 * User.fromRaw(input); // normalizes: seals the schema's output
 * ```
 *
 * The second argument converts what both return into your own type.
 */
export function schema<
  S extends CompanionBuilderState & { readonly kind: "val" | "record" },
  I,
  O,
  R = SchemaResult<S["val"]>,
>(
  standard: StandardSchema<I, O>,
  to?: (result: SchemaResult<S["val"]>) => R,
): SchemaPlugin<S, I, O, R>;
export function schema(
  standard: StandardSchema<unknown, unknown>,
  to: (result: SchemaResult<unknown>) => unknown = (result) => result,
): unknown {
  // `check` seals the input itself, so the subtrees a patch did not touch keep their identity.
  const run =
    (brand: (value: unknown) => unknown, check?: boolean) =>
    (input: unknown): unknown => {
      const result = standard["~standard"].validate(input);
      // A promise has no `issues`, so an input the schema rejects would pass.
      if ("then" in result) {
        throw new TypeError(development ? "the schema must be synchronous" : undefined);
      }

      return to(
        result.issues
          ? { issues: result.issues }
          : check && !equals(input as never, result.value as never)
            ? { issues: [{ message: "the schema changes this value" }] }
            : { value: brand(check ? input : result.value) },
      );
    };
  const fromRaw = Object.assign(run(own), { nocopy: run(adopt) });

  return (builder: CompanionBuilder<CompanionBuilderState & { readonly kind: "val" }>) =>
    builder
      .implSeal((input, seal) => run(seal as never, true)(input))
      // Assigned to the companion, because a member `implAssoc` returns is bound and loses
      // `nocopy`.
      .implAssoc((companion) => (Object.assign(companion, { fromRaw }), {}));
}
