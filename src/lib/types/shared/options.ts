import type { PrivateNames, UnpatchableKey } from "../../keys.ts";
import type { Promised } from "../../trait.ts";
import type { AnyVal, Collection, Declared, RecordNames, SeedOf, Unhidden } from "../../val.ts";
import type { Invalid } from "./invalid.ts";
import type { Same } from "./same.ts";

/** Type-only carrier for {@link Unpatchable}. */
export declare class UnpatchablePhantom<K extends string> {
  readonly [UnpatchableKey]: K;
}

/**
 * Removes `seal`, `create`, `fromRaw`, or a member registered with `.impl` or `.implAssoc`, from the
 * companion. A union removes several. A step's function still receives them. `.build()` rejects a
 * name that no step registered.
 *
 * Where `create` generates what a caller must not pass, such as an id, remove both `seal` and
 * `fromRaw`. Each of them accepts an id the caller chose.
 *
 * ```ts
 * const User = Val.companion<User>()
 *   .option<Private<"seal" | "fromRaw">>()
 *   .use(schema(UserSchema))
 *   .implCreate((name: string) => ({ id: crypto.randomUUID(), name }))
 *   .build();
 * ```
 */
export declare class Private<K extends string> {
  readonly [PrivateNames]: K;
}

export type Shown<A, H> = [H] extends [never] ? A : Omit<A, H & string>;

/** The names that an option, or each option in a union, hides. */
export type HiddenBy<X> = X extends Private<string> ? X[typeof PrivateNames] : never;

/**
 * Takes keys out of `patch`: the companion's, and the one a step's function receives.
 *
 * For what a `create` generates and nothing afterwards may change: an id, a `createdAt`, a version
 * counter.
 *
 * ```ts
 * const User = Val.companion<User>().option<Unpatchable<"id" | "createdAt">>().build();
 * ```
 */
// `any` satisfies every constraint, so the type itself reports it. It reads the key through
// `infer`, because against the constraint, `1 & K` resolves to `never` before `K` is known.
export type Unpatchable<K extends string> = [K] extends [infer X]
  ? 0 extends 1 & X
    ? Invalid<"`Unpatchable` takes key names, not `any`">
    : UnpatchablePhantom<K>
  : never;

// What `option` takes. A record has no `patch` to restrict. `Private` takes any name here:
// `Hideable` rejects one that no step can register, and `Unregistered` one that no step did.
// The phantom rather than `Unpatchable`, which is an `Invalid` for a payload with no key.
export type CompanionOption<V extends AnyVal> =
  | Private<string>
  | ([Declared<V>] extends [Collection] ? never : UnpatchablePhantom<keyof SeedOf<V> & string>);

// The names `Private` cannot hide. A trait's member is one, because `dyn` calls it.
export type Unhideable<V extends AnyVal> =
  | Unhidden
  | Promised<V>
  | ([Declared<V>] extends [Collection] ? "seal" | RecordNames<V> : never);

// `option`'s parameters: none, or the reason the type argument is rejected. A missing argument is
// `never`, and `any` satisfies every constraint. Options joined with `&` would hide only the names
// they share, or nothing. `Kept` holds the names `Private` cannot hide, and a wide `string`
// contains them.
export type NoOption<X, Kept> = [X] extends [never]
  ? [missing: OneOption]
  : [Joined<X>] extends [never]
    ? [HiddenBy<X> & Kept] extends [never]
      ? []
      : [kept: Invalid<"`Private` cannot hide a trait's member, or a name the companion keeps">]
    : [joined: OneOption];

// The keys `Unpatchable` may list on `V`. A record has no `patch` to restrict.
export type PatchableKeys<V extends AnyVal> = [Declared<V>] extends [Collection]
  ? never
  : keyof SeedOf<V> & string;

// Why `build` rejects the chain: one message for each hidden name that no step registered. `At` is
// `"Circle."` for a name that a variant's `option` hides.
export type Unregistered<Hidden, Names, At extends string = ""> = Hidden extends Names
  ? never
  : `no step registers the member "${At}${Hidden & string}" that \`Private\` hides`;

type OneOption =
  Invalid<'`option` takes one option, as in `.option<Private<"seal">>()`, or several joined with `|`'>;

// The members of the union that are options joined with `&`.
type Joined<X> =
  X extends Private<string>
    ? Same<X, Private<X[typeof PrivateNames]>> extends true
      ? never
      : X
    : X extends UnpatchablePhantom<string>
      ? Same<X, UnpatchablePhantom<X[typeof UnpatchableKey]>> extends true
        ? never
        : X
      : X;

// The options a builder holds, one entry for each `option` or `use`.
export type Options = readonly unknown[];

/** The keys that an option, or each option in a union, takes out of `patch`. */
export type UnpatchableKeys<X> =
  X extends UnpatchablePhantom<string> ? X[typeof UnpatchableKey] : never;
