import type { AnyEnum, Declared, DeclaredTraits, VariantOf, VariantsOf } from "../../enum.ts";
import type { Additions, Or } from "../../plugin.ts";
import type { AnyTrait, BrandsOf, NamesOf, TraitsOf } from "../../trait.ts";
import type { Invalid, Takes } from "../../val.ts";
import type { MemberNames, TraitNames } from "./declaration.ts";
import type { Returned } from "./match.ts";

/** What one variant's builder state holds under `` `${N}:${K}` ``, or `D` where nothing does. */
export type At<VM, N extends string, K extends string, D = undefined> = `${N}:${K}` extends keyof VM
  ? unknown extends VM[`${N}:${K}`]
    ? D
    : VM[`${N}:${K}`]
  : D;

/** What a variant's gates return: its seal's return, or the variant. */
export type Sealed<E extends AnyEnum, N extends keyof VariantsOf<E>, F> = [F] extends [undefined]
  ? VariantOf<E, N>
  : Returned<F>;

/**
 * Rejects a name an earlier step registered, as `Grown` does, and a trait member's name, because the
 * companion and `dyn` would still call the trait's.
 */
// One type gives both messages, because two messages intersect to `never`.
export type Unclaimed<E extends AnyEnum, M, Taken> = M & {
  [K in keyof M]: K extends MemberNames<Declared<E>["traits"]>
    ? Invalid<"a trait the enum declares answers to this name">
    : K extends Taken
      ? Invalid<"this name is already taken">
      : unknown;
};

// The member names of the declared traits a plugin does not implement. The plugin may not use them
// for its own members.
export type Unimplemented<Tr, Done, N = TraitNames<Tr>> = N extends Done
  ? never
  : keyof BrandsOf<Tr>[N & keyof BrandsOf<Tr>];

// What a plugin adds to one variant's builder state. A key holds `unknown` where the plugin did not
// take its step, which `At` reads as absent. The condition is not `"members" extends B["steps"]`,
// because TypeScript writes `B["members"]` under it as another type in the declaration.
//
// The keys do not depend on `B`. The builder's variants are a mapped type that reads them, and
// where they depend on `B`, `use`'s return type stays unresolved and compares different from its
// own declaration.
export type VariantAdded<N extends string, B extends Additions> = {
  [K in `${N}:seal`]: Or<B["seal"], unknown>;
} & { [K in `${N}:create`]: Or<B["creator"], unknown> } & {
  [K in `${N}:members`]: B["members"];
} & {
  [K in `${N}:assoc`]: B["assoc"];
} & {
  [K in `${N}:closed`]: [Extract<B["steps"], "members">] extends [never] ? unknown : true;
};

/**
 * What `implTrait` on the union accepts for `Tr`. A trait one variant declares is that variant's
 * to implement.
 */
export type UnionTakes<E extends AnyEnum, Tr extends AnyTrait, M, Ok> =
  string extends NamesOf<Tr>
    ? Takes<E, Tr, M, Ok>
    : [NamesOf<Tr>] extends [TraitNames<DeclaredTraits<E>>]
      ? Takes<E, Tr, M, Ok>
      : [NamesOf<Tr>] extends [TraitsOf<E>]
        ? "a variant declares this trait, so it implements the trait itself"
        : Takes<E, Tr, M, Ok>;

// An enum has no seal or `create` to register. `Steps` holds the steps the plugin took.
export type Ungated<Steps> = [Extract<Steps, "implSeal" | "implCreate">] extends [never]
  ? unknown
  : Invalid<"an enum has no seal or `create` of its own; apply this plugin to a variant">;
