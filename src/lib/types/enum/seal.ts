import type { AnyEnum, Tagged, VariantsOf } from "../../enum.ts";
import type { Invalid, OfPayload, Synchronous } from "../../val.ts";

/**
 * Checks the seal passed to `.implSeal`. `S` is the seal the step expects. See `CheckedSeal` in
 * `types/shared/seal.ts`.
 */
export type CheckedSeal<
  S extends (...args: never[]) => unknown,
  A extends readonly unknown[],
  R,
> = ((...args: A) => R) extends S
  ? Synchronous<R, OfPayload<A, Parameters<S>[0]>>
  : // See `CheckedSeal` in `types/shared/seal.ts`.
    (
      ...args: Parameters<S>
    ) => Invalid<"a seal is one function taking the read-only payload, and the default seal alone after it">;

/** Every field some variant declares. */
type VariantFields<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: keyof VariantsOf<E>[N];
}[keyof VariantsOf<E>];

/**
 * A tagged payload that holds no other variant's field. TypeScript accepts an object whose tag is a
 * union wherever each of the tag's values fits, so one holding every variant's fields would pass a
 * union of {@link Tagged} and keep the fields the selected variant does not declare.
 */
export type Exclusive<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: Tagged<E, N> & {
    readonly [K in Exclude<VariantFields<E>, keyof Tagged<E, N>>]?: never;
  };
}[keyof VariantsOf<E>];

/** What `.implSeal`'s check says of the seal a plugin registered. `S` is as in {@link CheckedSeal}. */
export type PluginSeal<S extends (...args: never[]) => unknown, F> = [F] extends [
  (...args: infer A) => infer R,
]
  ? CheckedSeal<S, A, R>
  : unknown;
