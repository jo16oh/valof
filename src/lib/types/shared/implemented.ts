import type { AnyTrait, TraitPhantom } from "../../trait.ts";
import type { Invalid } from "../../val.ts";
import type { BrandsOf, NamesOf } from "./trait-declaration.ts";

// The names among `Tr`'s traits that declare no members.
export type Memberless<Tr extends AnyTrait> = {
  [K in NamesOf<Tr>]: [keyof BrandsOf<Tr>[K]] extends [never] ? K : never;
}[NamesOf<Tr>];

// The members of `V`'s traits, except those in `Done`. Only `implTrait` may register them.
export type Promised<V, Done = never> = V extends TraitPhantom<infer B> ? Undone<B, Done> : never;

// An alias of its own, which a declaration writes by name. A conditional it writes out in full
// does not compare equal to this one.
export type Undone<B, Done, N = keyof B> = N extends Done ? never : keyof B[N & keyof B];

// Why `build` rejects a chain that registered `T`: one message for each trait of `V` with a member
// `T` lacks, except those in `Skip`. `At` is `"Circle."` for a trait a variant declares.
// The message is written where the trait's name is known. TypeScript compares an unresolved template
// literal by reference, and a builder would then differ from its own declaration.
export type MissingOf<V, T, Skip = never, At extends string = ""> =
  V extends TraitPhantom<infer B>
    ? {
        [K in keyof B]: K extends Skip
          ? never
          : [T, keyof B[K]] extends [Requiring<keyof B[K]>, keyof T]
            ? never
            : `the companion does not implement the trait "${At}${K & string}"; add \`.implTrait\``;
      }[keyof B]
    : never;

// What a companion with every member in `K` is assignable to. A record without those keys listed, as
// `Record<string, …>`, is not, nor is one where a key is optional.
// `keyof T` is compared too, because `{}` is assignable to `{ valueOf: unknown }`.
// `T` is compared whole. A conditional over each key of `T` that reads the key's modifier, as
// `{} extends Pick<T, P>`, makes a generic builder differ from its own declaration.
type Requiring<K extends PropertyKey> = { [P in K]: unknown };

// A builder's `build`, or why it is rejected.
// A property, so the error is placed on `.build` and the companion is not returned.
export type Build<Missing, C> = [Missing] extends [never] ? () => C : Invalid<Missing & string>;
