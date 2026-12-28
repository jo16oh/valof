import type { AnyTrait } from "../../trait.ts";
import type { UnionToIntersection } from "../../val.ts";
import type { BrandsOf } from "./trait-declaration.ts";

/** A trait, or several intersected, but not a union of them. */
export type OneTrait<Tr> = Kind<Tr> & AnyTrait & Single<Tr>;

// The key is the error message. Without it, the checker reports the key of `AnyTrait`, which is
// written for a trait used as a value's type.
type Kind<Tr> = {
  readonly [K in "not a trait" as [Tr] extends [AnyTrait] ? never : K]: never;
};

// The key is the error message. For a union, the checker reports the key as missing from each trait
// in it.
type Single<Tr> = {
  readonly [K in UnionMessage as [Tr] extends [UnionToIntersection<Tr>] ? never : K]: never;
};

type UnionMessage =
  "a union of traits is not a trait; write `Impl<A> | Impl<B>` for a value implementing either";

/** One trait, not several intersected, as `companion` and `implTrait` take it. */
export type LoneTrait<Tr> = Kind<Tr> & AnyTrait & Lone<Tr> & Single<Tr>;

// The key is the error message. For an intersection, the checker reports the key as missing from it.
type Lone<Tr> = {
  readonly [
    K in LoneMessage as [Tr] extends [UnionToIntersection<Tr>]
      ? [BrandNames<Tr>] extends [UnionToIntersection<BrandNames<Tr>>]
        ? never
        : K
      : K
  ]: never;
};

type BrandNames<Tr> = keyof BrandsOf<Tr>;

type LoneMessage = "`Trait.companion` and `implTrait` take one trait; write one for each trait";
