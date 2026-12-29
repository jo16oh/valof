import {
  createMembers,
  type Arity,
  type Duals,
  type LooseArity,
  type Looses,
} from "./dual/index.ts";
import { Shared, Traits } from "./keys.ts";
import type { InvalidKey, RefusedKey, TraitBrands, TraitTypes } from "./keys.ts";
import * as Trait from "./namespace/trait.ts";
import type { Memberless } from "./types/shared/implemented.ts";
import type { LoneTrait, OneTrait } from "./types/shared/one-trait.ts";
import type {
  BrandsOf,
  FinalsOf,
  MembersOf,
  NamesOf,
  ShapeOf,
  TraitsOf,
} from "./types/shared/trait-declaration.ts";
import type { Bound, Unbound } from "./types/shared/unbound.ts";
import type { ShapeFault } from "./types/trait/fault.ts";
import type { AnyMembers, Declarable, OneMembers } from "./types/trait/members.ts";
import {
  type AssocMembers,
  type Checked,
  type CollectionNames,
  type Grown,
  type Own,
  type Invalid,
  type IsOneLiteral,
  type OneLiteral,
  type Primitive,
  type IsUnion,
  type AnyField,
  type AnyKeys,
  type UnionToIntersection,
  type Wired,
} from "./val.ts";

export type { LoneTrait, OneTrait } from "./types/shared/one-trait.ts";
export type {
  BrandsOf,
  FieldsOf,
  FinalsOf,
  MembersOf,
  NamesOf,
  ShapeOf,
  TraitsOf,
  VerdictOf,
} from "./types/shared/trait-declaration.ts";
export type { Bound, Unbound } from "./types/shared/unbound.ts";
export type { Build, MissingOf, Promised, Undone } from "./types/shared/implemented.ts";

declare const SelfMark: unique symbol;

/**
 * The implementing Val, standing in for it inside a trait's member signatures.
 *
 * An opaque marker rather than a reference to the trait, which would be circular. It may appear only
 * as a member's first parameter, and `implTrait` substitutes the Val for it. No other parameter may
 * use it, because a {@link Dyn} would pass another Val there. The return type may not use it either.
 * Where another parameter is a value implementing the trait, type it with {@link Impl}:
 * `(self: Self, other: Impl<Same>) => boolean`.
 */
export type Self = { readonly [SelfMark]: true };

type AnyMember = (self: never, ...args: never[]) => unknown;

export declare const FinalMark: unique symbol;

/**
 * Marks a member the trait implements permanently. `implTrait` may not replace it, and rejects the
 * trait until the trait's companion implements it.
 *
 * The mark exists only in the type, so it costs nothing at run time. The declaration shows it:
 *
 * ```ts
 * type Greetable = Trait<
 *   "Greetable",
 *   { name: string },
 *   { greet: (self: Self) => string; shout: Final<(self: Self) => string> }
 * >;
 * ```
 */
export type Final<F extends AnyMember> = F & { readonly [FinalMark]: true };

/**
 * The members a trait declares, whichever side implements them.
 */
export type Members = Readonly<Record<string, AnyMember>>;

/**
 * Type-only nominal identity, carried by every Val declaring a trait and by {@link Impl}. Private
 * members disappear from `keyof` and object spreads, so the brand stays out of `{ ...value }`.
 */
// Exported for the same reason as `Phantom` in `val.ts`.
export declare class TraitPhantom<B> {
  private readonly [TraitBrands]: B;
  /** Declaration emit erases private field types; protected keeps the brand map recoverable. */
  protected readonly [TraitTypes]: B;
}

/**
 * What a trait declares, read where the trait is used. `brands` maps the trait's name to its
 * members, `shape` is the shape, and `verdict` maps the name to the members as {@link Declarable}
 * checked them. Several traits intersect into one. Their records intersect by name, and their
 * shapes intersect.
 */
// The key is the error message. When a value's type is a trait, the checker reports the key as
// missing from the value.
export declare class TraitDeclaration<D> {
  protected readonly "a trait is only a declaration; type a value implementing it with `Impl<Trait>`": D;
}

/**
 * Every trait, as a constraint.
 */
export type AnyTrait = TraitDeclaration<{
  readonly brands: Readonly<Record<string, Members>>;
  readonly shape: unknown;
  readonly verdict: Readonly<Record<string, Members & Unrejected>> & Unrejected;
}>;

/**
 * Matches any trait, broken or not, without reading its verdict. Checking a trait against
 * {@link AnyTrait} computes the verdict, which reads the shape, and a `Rec` in the shape resolves
 * the Val still being declared.
 */
export type LooseTrait = TraitDeclaration<{
  readonly brands: Readonly<Record<string, Members>>;
  readonly shape: unknown;
  // oxlint-disable-next-line typescript/no-explicit-any -- any verdict, without computing it
  readonly verdict: any;
}>;

// A broken declaration leaves an `Invalid` or a `Refused` in place of a trait's members. Both have
// only a symbol key, which `Record<string, …>` does not check.
type Unrejected = { readonly [InvalidKey]?: never; readonly [RefusedKey]?: never };

/**
 * A structural contract shared by several Vals: the fields they hold, plus the members they share.
 * `M` declares every function, and the declaration says which side implements one: {@link Final}
 * reserves a member for the trait, and every other one a Val may replace through `implTrait`.
 *
 * A trait is only a declaration. The type of a value implementing it is {@link Impl}.
 */
// A broken declaration puts the annotated version in the verdict, the way an invalid payload lands
// in a Val's brand. `Members` admits functions alone, so an `Invalid` there stops the trait
// satisfying `AnyTrait`, and every gate requires an `AnyTrait`. So the companion, `Val`, `Dyn`
// and `implTrait` all report it without a check of their own.
type Trait<
  K extends OneLiteral<K, "a trait's name must be one string literal">,
  Shape extends DeclarableShape<Shape>,
  M extends Members & OneMembers<M, Shape> = Record<never, never>,
> = TraitDeclaration<{
  readonly brands: { readonly [P in K]: M };
  readonly shape: Shape;
  readonly verdict: IsOneLiteral<K> extends false
    ? Invalid<"a trait's name must be one string literal">
    : // `any` satisfies the members' constraint, so only the verdict reports it.
      0 extends 1 & M
      ? Invalid<"a trait's members cannot be `any`; write them">
      : IsUnion<M> extends false
        ? {
            readonly [P in K]: [ShapeFault<Shape>] extends [never]
              ? [Shape] extends [Checked<Shape>]
                ? // An `any` member satisfies the check below too.
                  [AnyMembers<M>] extends [never]
                  ? [M] extends [Declarable<Shape, M>]
                    ? M
                    : Declarable<Shape, M>
                  : Invalid<"a trait member cannot be `any`; write its signature">
                : Checked<Shape>
              : Invalid<ShapeFault<Shape>>;
          }
        : Invalid<"a trait's members must be one object type, not a union">;
}>;

export { Trait };

// The declaration's checks as constraints, so the type argument reports them. The verdict repeats
// them for `any` and `never`, which satisfy every constraint. Each reads its argument through
// `infer`, as `OneLiteral` does: passing it to a conditional in its own constraint is circular
// (TS2313).
export type DeclarableShape<Shape> = [Shape] extends [infer S]
  ? [ShapeFault<S>] extends [never]
    ? // `AnyKeys` reads `keyof S`, which stays unresolved for `` `x${string}` & {} ``.
      [S, Extract<S, Primitive>] extends [object, never]
      ? [AnyKeys<S>] extends [never]
        ? Checked<S>
        : Invalid<AnyField<S>>
      : Checked<S>
    : Invalid<ShapeFault<S>>
  : unknown;

/**
 * A value implementing the trait: any Val declaring it. A {@link Dyn} is not one; pass `box.value`
 * instead. Write several traits as one intersection, `Impl<Greetable & Serializable>`, as in a
 * Val's declaration. A trait's member may take one after {@link Self}.
 */
export type Impl<Tr extends OneTrait<Tr>> = ShapeOf<Tr> & TraitPhantom<BrandsOf<Tr>>;

/** Any value implementing a trait, as a constraint. */
export type AnyImpl = TraitPhantom<unknown>;

/**
 * The trait brands a Val carries, or nothing when it declares none.
 *
 * The same class {@link Impl} carries, which is what keeps a Val assignable to it. Several traits
 * are one intersection: `Val<"User", P, Greetable & Serializable>`. Their brand maps intersect too,
 * so the Val stays assignable to each of them.
 */
export type TraitBrand<Tr extends AnyTrait> = [Tr] extends [never]
  ? unknown
  : TraitPhantom<BrandsOf<Tr>>;

/**
 * A value paired with one Val's implementation of a trait: Rust's `Box<dyn Trait>`, with the
 * vtable passed rather than looked up. The concrete Val is gone, which is what lets values of
 * different types share an array.
 *
 * It holds the trait's members and `value`, nothing else. Read a field through `box.value`, and
 * pass `box.value` to a function taking `Impl<Greetable>`, since a box is not one.
 *
 * Not a Val, and not the value either: it is a proxy, so it has its own identity. It has no
 * `equals` and no `patch`, and a payload cannot hold one.
 */
export type Dyn<Tr extends OneTrait<Tr>> = Boxed<Tr>;

type Boxed<Tr extends OneTrait<Tr>> = Bound<UnionToIntersection<MembersOf<Tr>>> & {
  /** The value the box holds. */
  readonly value: Impl<Tr>;
};

/**
 * Where a companion records every member `implTrait` registered. Read by
 * {@link TraitCompanion.dyn}.
 *
 * One flat record, because no two traits on a Val may register the same name. A box therefore
 * binds every member the Val implements, and the ones outside this trait are invisible through
 * {@link Dyn}.
 */
export type TraitHost = { readonly [Traits]: Members };

/**
 * What the trait's `.build()` returns: the members declared {@link Final}, and the
 * `.implAssoc` members. A member a Val may replace is not on it. Call such a member through
 * the Val's companion or a {@link Dyn}.
 */
// A trait namespace that could call a default would look like it dispatched, and it cannot: every
// call goes through the Val's companion or a `Dyn`, both of which reach the Val's own version. The
// replaceable members are on the object all the same, since telling them apart at run time would
// take a mark the type erases.
//
// What it publishes takes the trait, not the shape the implementation was written over. A trait is
// a contract between Vals, and an object that merely holds the fields is not one of them.
export type TraitCompanion<
  Tr extends LoneTrait<Tr>,
  G = Record<never, never>,
  A = Record<never, never>,
> = Duals<Unbound<Pick<MembersOf<Tr>, FinalsOf<Tr> & keyof G>, Impl<Tr>>, Impl<Tr>> &
  Looses<A> & {
    /** Everything the trait implemented, which `implTrait` copies onto the Val. */
    readonly [Shared]: G;
    /** Builds a box, for the companions that implement the trait. */
    readonly [Traits]: (companion: TraitHost, value: unknown) => unknown;
  };

/**
 * Boxes a value of this companion's type with its implementation of the traits in the type
 * argument, as Rust's `value as &dyn Trait` does. See {@link Dyn}.
 */
// `Held` names the traits this companion boxes. A Val's companion boxes every trait that has a
// member, because `build` requires an implementation of each. `Elsewhere` is the message when another
// companion holds the traits named, and `Split` the message when two companions each hold some of
// them, as an enum's and a variant's can.
export type DynStep<
  V,
  Held = unknown,
  Elsewhere extends string = never,
  Split extends string = never,
> = <Tr extends OneTrait<Tr> = never>(
  value: [Tr] extends [never]
    ? Invalid<"name the trait to box as: `.dyn<Trait>(value)`">
    : [NamesOf<Tr>] extends [TraitsOf<V>]
      ? [Memberless<Tr>] extends [never]
        ? [NamesOf<Tr>] extends [Held]
          ? [V] extends [Impl<Tr>]
            ? V
            : Invalid<"this type does not declare the trait">
          : [Extract<NamesOf<Tr>, Held>] extends [never]
            ? Invalid<Elsewhere>
            : Invalid<Split>
        : Invalid<"a trait with no members has nothing to box">
      : Invalid<"this type does not declare the trait">,
) => Boxed<Tr>;

/**
 * What the trait implements itself: its own members, over the trait.
 *
 * The receiver is `Impl<Tr>` rather than `ShapeOf<Tr>` so that a member can call a {@link Final}
 * sibling through the companion, which publishes one taking `Impl<Tr>`. Contravariance keeps the
 * implementation assignable where `implTrait` binds it to the Val.
 */
export type Shared<Tr extends LoneTrait<Tr>, G> = {
  // `-?`, since `implTrait` takes each member given here as implemented.
  readonly [K in keyof G]-?: K extends keyof MembersOf<Tr>
    ? Unbound<MembersOf<Tr>, Impl<Tr>>[K]
    : "a trait's own implementation must be one of its members";
};

/**
 * What the function passed to `implTrait` returns: the members the trait left open, and any
 * override of the ones it implemented.
 */
// A `Final` member is declared `never` rather than left out. Left out, it is only the excess
// property check that rejects one, and that check reads a fresh object literal alone: a payload
// taken from an existing value would carry the override straight through.
export type Implement<Tr extends AnyTrait, G, V> = Unbound<Omit<MembersOf<Tr>, keyof G>, V> &
  Partial<Unbound<Pick<MembersOf<Tr>, Exclude<keyof G, FinalsOf<Tr>> & keyof MembersOf<Tr>>, V>> &
  Partial<Record<Closed<Tr>, never>>;

/** The names `implTrait` rejects: the {@link Final} members, and the names a companion has. */
// A member under a name that a companion has would replace the companion's own. A generic plugin is
// written before the kind of its companion is known, so every `implTrait` rejects the names of a
// Val's, an enum's and a record's companion.
export type Closed<Tr extends AnyTrait> =
  | FinalsOf<Tr>
  | Exclude<Wired | "match" | CollectionNames, keyof MembersOf<Tr>>;

/**
 * What `Trait.companion` returns, which `impl` adds to and `.build()` closes.
 */
export interface TraitBuilder<
  Tr extends LoneTrait<Tr>,
  G = Record<never, never>,
  A = Record<never, never>,
> {
  /**
   * Closes the chain and returns the companion. The builder holds the steps alone: the members
   * are the companion's.
   */
  build: () => TraitCompanion<Tr, G, A>;
  /**
   * Collects members that do not take the trait first, such as one over boxes:
   * `total: (shapes: readonly Dyn<Sized>[]) => …`. Write it any number of times. The function
   * receives nothing.
   *
   * `implTrait` does not copy them onto a Val. A member reaching the companion references it and
   * annotates its return type. A member taking more than one argument can be called with its first argument first, or last.
   */
  implAssoc: <M extends TraitAssoc<Tr>>(
    fns: () => Grown<keyof A, M> & LooseArity<M, Wired | keyof MembersOf<Tr>> & ThisType<undefined>,
  ) => TraitBuilder<Tr, G, A & Own<M, AssocMembers>>;
  /**
   * Implements over the trait the members the function returns. The declaration says which
   * side of the contract implements a member: a Val may replace an ordinary member through
   * `implTrait`, and may not replace one declared {@link Final}.
   *
   * Write it any number of times. The function receives nothing. A member calling a {@link Final}
   * sibling references the companion and annotates its return type. A member a Val may replace is
   * not on the companion; see {@link TraitCompanion}.
   *
   * A member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}.
   */
  impl: <H extends Shared<Tr, H>>(
    fns: () => Grown<keyof G, H> & Arity<H> & ThisType<undefined>,
  ) => TraitBuilder<Tr, G & H, A>;
}

/** What `.implAssoc` accepts: anything but a member's name and a name the library reserves. */
type TraitAssoc<Tr extends AnyTrait> = AssocMembers & Partial<Record<keyof MembersOf<Tr>, never>>;

type AnyFn = (...args: never[]) => unknown;

const make = (impls: Record<string, unknown>): Record<string, unknown> => ({
  // Spread whole rather than the finals alone: the mark saying which those are is a type, gone by
  // now. Only the finals are named on the type, so the rest are unreachable without a cast.
  ...createMembers(impls),
  [Shared]: impls,
  // A proxy rather than a built object: a member is bound when it is called. Nothing is copied, so
  // the box costs one allocation whatever the trait holds.
  [Traits]: (companion: TraitHost, value: unknown) =>
    new Proxy(
      {},
      {
        // A key the record lacks is read from the target, so it returns what `Object.prototype`
        // holds, as the box's type shows.
        get(target, key) {
          const members = companion[Traits] as unknown as Record<PropertyKey, AnyFn>;
          const member = Object.hasOwn(members, key) && members[key];
          return key === "value"
            ? value
            : member
              ? (...args: never[]) => member(value as never, ...args)
              : (Reflect.get(target, key) as unknown);
        },
      },
    ),
});

/**
 * Declares a trait's runtime side: what every Val implementing it shares.
 */
export const companion = <Tr extends LoneTrait<Tr> = never>(): [Tr] extends [never]
  ? Invalid<"name the trait: `Trait.companion<Trait>()`">
  : TraitBuilder<Tr> => builder() as never;

type Step = () => Record<string, unknown>;

/** One builder state: the `impl` functions and the `implAssoc` ones registered so far. */
const builder = (impl: Step[] = [], assoc: Step[] = []): object => ({
  impl: (fns: Step) => builder([...impl, fns], assoc),
  implAssoc: (fns: Step) => builder(impl, [...assoc, fns]),
  build: () => ({ ...make(merged(impl)), ...createMembers(merged(assoc), true) }),
});

const merged = (steps: Step[]): Record<string, unknown> =>
  Object.assign({}, ...steps.map((fns) => fns())) as Record<string, unknown>;
