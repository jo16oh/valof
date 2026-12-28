import type { AnyEnum, Declared, SeedFor, VariantsOf } from "../../enum.ts";
import type { VariantName, VariantOptionKey } from "../../keys.ts";
import type { Options, Private, Unhidden, UnpatchableKeys, UnpatchablePhantom } from "../../val.ts";
import type { MemberNames } from "./declaration.ts";

/** What `option` on variant `N` added, among the enum's options. */
export declare class VariantOption<N extends string, X> {
  readonly [VariantOptionKey]: X;
  readonly [VariantName]: N;
}

/** Every key some variant's seal takes. */
export type AnyKey<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: keyof SeedFor<E, N>;
}[keyof VariantsOf<E>] &
  string;

/** What the enum's `option` takes. See `CompanionOption` in `types/shared/options.ts`. */
export type EnumOption<E extends AnyEnum> = Private<string> | UnpatchablePhantom<AnyKey<E>>;

/** The names `Private` cannot hide on the enum. */
export type UnhideableOnEnum<E extends AnyEnum> =
  | Unhidden
  | "match"
  | Exclude<keyof VariantsOf<E>, "seal" | "create">
  | MemberNames<Declared<E>["traits"]>;

/** What one variant's `option` takes. */
export type OptionOn<E extends AnyEnum, N extends keyof VariantsOf<E>> =
  | Private<string>
  | UnpatchablePhantom<keyof SeedFor<E, N> & string>;

export type OptionsOf<X, N> =
  X extends VariantOption<N & string, unknown> ? X[typeof VariantOptionKey] : never;

/** The keys `patch` leaves out on one variant: the enum's, and the variant's own. */
export type Unpatched<O extends Options, N> =
  | UnpatchableKeys<O[number]>
  | UnpatchableKeys<OptionsOf<O[number], N>>;
