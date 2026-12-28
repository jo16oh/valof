import type { AnyTrait, FinalMark, TraitDeclaration, TraitPhantom } from "../../trait.ts";
import type { DeepReadonly } from "../../val.ts";

/** The fields a trait requires, read-only. */
export type ShapeOf<Tr extends AnyTrait> = DeepReadonly<FieldsOf<Tr>>;

/** The fields a trait requires, as the declaration wrote them. */
export type FieldsOf<Tr> =
  Tr extends TraitDeclaration<infer D>
    ? // Literal shapes that contradict intersect the declarations to `never`, and inferring the shape from `never` gives `unknown`.
      [D] extends [never]
      ? never
      : D extends { readonly shape: infer S }
        ? S
        : never
    : never;

/** The trait's name mapped to its members, as declared. */
export type BrandsOf<Tr> = Tr extends TraitDeclaration<{ readonly brands: infer B }> ? B : never;

/**
 * The trait's name mapped to its members, with an `Invalid` in place of each one `Declarable`
 * rejects. Unconstrained, so that a broken declaration, which does not satisfy {@link AnyTrait}, can
 * be read out.
 */
export type VerdictOf<Tr> = Tr extends TraitDeclaration<{ readonly verdict: infer V }> ? V : never;

/**
 * The traits a Val declares, or `never` when it declares none.
 *
 * Read through a conditional rather than an index: intersecting a plain Val with
 * {@link TraitPhantom} to reach the key would return `string`, and every trait would look declared.
 */
export type TraitsOf<V> = V extends TraitPhantom<infer B> ? keyof B : never;

/** The names a trait carries: one, or several when traits were intersected. */
export type NamesOf<Tr extends AnyTrait> = keyof BrandsOf<Tr>;

/** The members the trait declares. */
export type MembersOf<Tr extends AnyTrait> = BrandsOf<Tr>[keyof BrandsOf<Tr>];

/** The ones declared `Final`: the trait's to implement, and no Val's to replace. */
export type FinalsOf<Tr extends AnyTrait> = {
  [K in keyof MembersOf<Tr>]: MembersOf<Tr>[K] extends { readonly [FinalMark]: true } ? K : never;
}[keyof MembersOf<Tr>];
