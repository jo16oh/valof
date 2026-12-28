import { development } from "./env.ts";
import type {
  CompanionBuilderState,
  Creates,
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
  type Collection,
  type Invalid,
  type Phantom,
  type SeedOf,
  type Primitive,
} from "./val.ts";

/** A problem a schema reports, as Standard Schema declares it. */
export interface SchemaIssue {
  readonly message: string;
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined;
}

/**
 * What the seal (and a record's `fromEntries`, `set` and `delete`) and `fromRaw` return without a
 * second argument to {@link schema}: the Val as `value`, or the problems as `issues`.
 */
export type SchemaResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly SchemaIssue[] };

// The part of `StandardSchemaV1` that valof reads, copied so that valof has no dependency. `R` is
// what `validate` returns.
export interface StandardSchema<I, O, R = SchemaResult<unknown> | Promise<SchemaResult<unknown>>> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => R;
    readonly types?: { readonly input: I; readonly output: O } | undefined;
  };
}

// The payload with mutable arrays, which a schema's input declares. A nested Val becomes the
// intersection of the Val and its payload, so a schema can take either.
export type Thawed<T> = T extends Primitive | undefined
  ? T
  : T extends AnyVal
    ? // Not `PayloadOf`, which also opens the Vals that `T` holds. An array of Vals would not fit a
      // schema that takes the Vals.
      T & Thawed<SeedOf<T>>
    : // An array goes through `Array`, whose argument is deferred. The mapped type would resolve a
      // `Rec` in it without end.
      T extends readonly (infer E)[]
      ? E[] extends T
        ? Thawed<E>[]
        : { -readonly [K in keyof T]: Thawed<T[K]> }
      : { -readonly [K in keyof T]: Thawed<T[K]> };

// Checks that the schema's input accepts the payload `P`, and that its output fits it. `W` is the
// Val, and `K` and `V` the key and value of a record.
//
// A record's keys are compared by themselves. TypeScript assigns a `Record<string, V>` to a record
// keyed by a Val, and compares no key that a pattern does not match, so an output with other keys
// fits the payload, and a payload fits an input that takes other keys.
export type Fitting<P, W, I, O, K = never, V = never> = [K] extends [never]
  ? [Thawed<P | W>] extends [I]
    ? [O] extends [P | W]
      ? unknown
      : Invalid<"the schema's output does not fit the payload">
    : Invalid<"the schema's input does not take the payload">
  : [Taking<I, K, V>] extends [never]
    ? Invalid<"the schema's input does not take the payload">
    : [O] extends [W]
      ? unknown
      : // Mapped, because an interface fits no index signature.
        [{ [P in keyof O]: O[P] }] extends [{ readonly [key: string]: V }]
        ? [KeysOf<O>] extends [K]
          ? unknown
          : Invalid<"the schema's output has keys that do not fit the record's key type">
        : Invalid<"the schema's output does not fit the payload">;

// The members of the input `I` that take a record with keys `K` and values `V`. One that declares no
// key, such as `unknown`, takes any keys. Each member is checked by itself, so that one member cannot
// take the keys while another takes the values.
export type Taking<I, K, V> = I extends unknown
  ? [{ [key: string]: Thawed<V> }] extends [I]
    ? [keyof I] extends [never]
      ? I
      : [K] extends [Named<keyof I>]
        ? I
        : never
    : never
  : never;

// The keys of each member of a union, which `keyof` reduces to the common ones. An output with no
// key gives `0`, because it may hold any.
export type KeysOf<O> = O extends unknown
  ? [keyof O] extends [never]
    ? 0
    : Named<keyof O>
  : never;

/** A numeric key as the string it is at run time. */
type Named<K> = K extends number ? `${K}` : K;

// The `fromRaw` that `schema` registers.
export interface FromRaw<I, R> {
  /**
   * Runs the schema and brands its output, without checking the output again. Returns what the seal
   * returns.
   */
  fromRaw: ((input: I) => R) & {
    /** The same, without copying the schema's output. */
    nocopy: (input: I) => R;
  };
}

export type SchemaPlugin<S extends CompanionBuilderState, I, O, R> = (
  builder: CompanionBuilder<S> & Fitting<S["payload"], S["val"], I, O, S["key"], S["value"]>,
) => Plugged<
  Put<
    Nothing<S>,
    {
      sealed: R;
      create: Creates<(...args: S["args"]) => R>[S["kind"]];
      // Without the payload, which `Fitting` checks. TypeScript would write a record's payload into
      // the user's `.d.ts`, where a key that is a Val compares different from the source's.
      seal: () => R;
      assoc: FromRaw<I, R>;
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
      const result = standard["~standard"].validate(input) as SchemaResult<unknown>;
      // A promise has no `issues`, so an input the schema rejects would pass.
      if (typeof (result as unknown as PromiseLike<unknown>).then === "function") {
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
      .implSeal((input, sealed) => run(sealed as never, true)(input))
      .implAssoc(() => ({ fromRaw }));
}

// Whether `toSchema` takes a companion, as `unknown` or the reason it does not.
// `[C]` keeps a union of companions whole. Checked one by one, a single companion that fits would
// make the result `unknown`.
export type Convertible<C> = [C] extends [{ readonly fromRaw: (input: never) => infer R }]
  ? [R] extends [SchemaResult<AnyVal>]
    ? [MadeIn<R>] extends [never]
      ? Unreadable
      : unknown
    : Unreadable
  : Invalid<"the companion has no `fromRaw` that takes one argument; add one with `.use(schema(…))` or `.implAssoc`">;

type Unreadable = Invalid<"`fromRaw` must return `{ value }`, holding the Val, or `{ issues }`">;

// The input `toSchema` declares for the companion `C`: what its `fromRaw` takes, and for a record,
// the same values under the record's own keys.
export type RawOf<C> = C extends { readonly fromRaw: (input: infer I) => infer R }
  ? I | RecordIn<I, MadeIn<R>>
  : never;

// The Val that the `fromRaw` of the companion `C` makes.
export type MadeBy<C> = C extends { readonly fromRaw: (input: never) => infer R }
  ? MadeIn<R>
  : never;

type MadeIn<R> = R extends { readonly issues: readonly SchemaIssue[] }
  ? never
  : R extends { readonly value: infer V }
    ? V
    : never;

// The input `I` with the keys of the record `V`, where `I` takes the record. TypeScript assigns no
// record keyed by a pattern or a Val to a `Record<string, …>`, so without these keys such a record's
// schema would not fit inside the schema of a Val that holds the record.
type RecordIn<I, V> = V extends Phantom<string, Collection> & AnyVal
  ? Rekeyed<Taking<I, Named<keyof SeedOf<V>>, SeedOf<V>[keyof SeedOf<V>]>, keyof SeedOf<V>>
  : never;

// The values are the input's own. Those of `SeedOf` hold a private type of `val.ts`, which a user's
// `.d.ts` cannot reference (TS4023).
type Rekeyed<I, K extends PropertyKey> = I extends unknown ? { [P in K]: I[keyof I] } : never;

/**
 * Makes a [Standard Schema](https://standardschema.dev) from a companion's `fromRaw`, for a library
 * that takes one, or for the schema of a Val that holds the companion's Val.
 *
 * ```ts
 * const ItemSchema = type({ name: "string", price: toSchema(Money) });
 * ```
 *
 * `fromRaw` must return `{ value }` or `{ issues }`, as it does from {@link schema} without a second
 * argument.
 */
export function toSchema<C>(
  companion: C & Convertible<C>,
): StandardSchema<RawOf<C>, MadeBy<C>, SchemaResult<MadeBy<C>>>;
export function toSchema(companion: {
  readonly fromRaw: (input: unknown) => SchemaResult<unknown>;
}): StandardSchema<unknown, unknown, SchemaResult<unknown>> {
  return {
    "~standard": { version: 1, vendor: "valof", validate: (input) => companion.fromRaw(input) },
  };
}
