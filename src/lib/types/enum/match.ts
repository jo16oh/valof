import type { AnyEnum, Otherwise, TagOf, VariantOf, VariantsOf } from "../../enum.ts";

/** One handler per variant, its argument narrowed. */
type Handlers<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: (value: VariantOf<E, N>) => unknown;
};

/**
 * The keys whose handler runs for the rest: `[Otherwise]`, and `_` unless a variant is named `_`.
 */
type Wild<F> = typeof Otherwise | ("_" extends keyof F ? never : "_");

/**
 * What `match` accepts. `F` holds a handler per tag. Without a {@link Wild} key, the literal needs
 * every one of them. With one, it needs only that key, which takes `Rest` and is rejected once no
 * tag is left. The literal may hold only one of them. A key `F` does not hold gets `Stray`.
 *
 * The excess property check cannot reject a stray key: the parameter intersects `H`, which is
 * inferred from the literal, so the check is placed on the parameter instead (notes §11.1).
 */
// Only the key set `K` is inferred. Inferring the whole literal as `H` leaves `_`'s argument at
// `never`. A union of the two forms in place of the conditional reports a forgotten variant as
// "Property '_' is missing".
type Arms<F, K extends PropertyKey, Rest, Stray> = [Extract<K, Wild<F>>] extends [never]
  ? { [N in K | keyof F]: N extends keyof F ? F[N] : Stray }
  : {
      [N in K]: N extends keyof F
        ? F[N]
        : N extends Wild<F>
          ? [Exclude<keyof F, K>] extends [never]
            ? N extends "_"
              ? "every variant has a handler, so `_` never runs"
              : "every variant has a handler, so `[Otherwise]` never runs"
            : N extends "_"
              ? typeof Otherwise extends K
                ? "`[Otherwise]` handles the rest already"
                : Rest
              : Rest
          : Stray;
    };

export type EnumArms<E extends AnyEnum, K extends PropertyKey> = Arms<
  Handlers<E>,
  K,
  (rest: Exclude<E, Record<TagOf<E>, K>>) => unknown,
  "this enum has no such variant"
>;

export type TagArms<T extends PropertyKey, K extends PropertyKey, Stray> = Arms<
  { [N in T]: () => unknown },
  K,
  () => unknown,
  Stray
>;

/** What a registered seal hands back. The library never inspects it. */
export type Returned<F> = F extends (...args: never[]) => infer R ? R : never;
