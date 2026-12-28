import type { AnyEnum, VariantOf as One, VariantsOf } from "../../enum.ts";

/** The variant `N` names, or the union of them where `N` names several. */
// The entry exports this type. The types in enum.ts use their own `VariantOf`, because this one
// stays deferred while `N` is a type parameter. An error prints a type under the name it is declared
// with, so this one is declared as `VariantOf` too, which takes a file of its own.
export type VariantOf<E extends AnyEnum, N extends keyof VariantsOf<E>> = N extends N
  ? One<E, N>
  : never;
