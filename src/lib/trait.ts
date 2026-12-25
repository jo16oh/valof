import {
  createMembers,
  type Arity,
  type Duals,
  type LooseArity,
  type Looses,
  type Omission,
} from "./dual/index.ts";
import { Shared, Traits } from "./keys.ts";
import type { InvalidKey, RefusedKey, TraitBrands, TraitTypes } from "./keys.ts";
import * as Trait from "./namespace/trait.ts";
import {
  associated,
  type AnyVal,
  type AssocMembers,
  type Checked,
  type Code,
  type DeepReadonly,
  type Grown,
  type Own,
  type Invalid,
  type IsOneLiteral,
  type IsRec,
  type OneLiteral,
  type IsUnion,
  type Reserved,
  type Unfit,
  type UnionToIntersection,
  type Wired,
} from "./val.ts";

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

declare const FinalMark: unique symbol;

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
declare class TraitDeclaration<D> {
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
    : // `any` and `never` satisfy the members' constraint, so only the verdict reports them.
      0 extends 1 & M
      ? Invalid<"a trait's members cannot be `any` or `never`; write them">
      : [M] extends [never]
        ? Invalid<"a trait's members cannot be `any` or `never`; write them">
        : IsUnion<M> extends false
          ? {
              // `any` and `never` extend every branch below, so they are read first.
              readonly [P in K]: 0 extends 1 & Shape
                ? Invalid<"a trait's shape cannot be `any` or `never`; write its fields">
                : [Shape] extends [never]
                  ? Invalid<"a trait's shape cannot be `any` or `never`; write its fields">
                  : [Shape] extends [AnyImpl]
                    ? Invalid<"a trait's shape cannot be an `Impl`; write its fields">
                    : [Shape] extends [AnyTrait]
                      ? Invalid<"a trait's shape cannot be a trait; write its fields">
                      : [Shape] extends [AnyVal]
                        ? Invalid<"a trait's shape cannot be a Val or an enum; write its fields">
                        : IsRec<Shape> extends true
                          ? Invalid<"a trait's shape cannot be a `Rec`; write its fields">
                          : [Shape] extends [ReadonlyArray<unknown>]
                            ? Invalid<"a trait's shape must be a record of fields or a primitive">
                            : [Shape] extends [Checked<Shape>]
                              ? // An `any` member satisfies the check below too.
                                [AnyMembers<M>] extends [never]
                                ? [M] extends [Declarable<Shape, M>]
                                  ? M
                                  : Declarable<Shape, M>
                                : Invalid<"a trait member cannot be `any`; write its signature">
                              : Checked<Shape>;
            }
          : Invalid<"a trait's members must be one object type, not a union">;
}>;

export { Trait };

// The declaration's checks as constraints, so the type argument reports them. The verdict repeats
// them for `any` and `never`, which satisfy every constraint. Each reads its argument through
// `infer`, as `OneLiteral` does: passing it to a conditional in its own constraint is circular
// (TS2313).
export type DeclarableShape<Shape> = [Shape] extends [infer S]
  ? [S] extends [AnyImpl]
    ? Invalid<"a trait's shape cannot be an `Impl`; write its fields">
    : [S] extends [AnyTrait]
      ? Invalid<"a trait's shape cannot be a trait; write its fields">
      : [S] extends [AnyVal]
        ? Invalid<"a trait's shape cannot be a Val or an enum; write its fields">
        : IsRec<S> extends true
          ? Invalid<"a trait's shape cannot be a `Rec`; write its fields">
          : [S] extends [ReadonlyArray<unknown>]
            ? Invalid<"a trait's shape must be a record of fields or a primitive">
            : [S] extends [object]
              ? [Unfit<S>] extends [never]
                ? Checked<S>
                : Invalid<`no value fits ${Code<Unfit<S> & string>}`>
              : Checked<S>
  : unknown;

type AnyMembers<M> = { [K in keyof M]-?: 0 extends 1 & M[K] ? K : never }[keyof M];

type OneMembers<M, Shape> = [M] extends [infer X extends Members]
  ? IsUnion<X> extends true
    ? Invalid<"a trait's members must be one object type, not a union">
    : Declarable<Shape, X>
  : Members;

/**
 * A value implementing the trait: any Val declaring it, or a {@link Dyn}. Write several traits as
 * one intersection, `Impl<Greetable & Serializable>`, as in a Val's declaration. A trait's member
 * may take one after {@link Self}.
 */
export type Impl<Tr extends OneTrait<Tr>> = ShapeOf<Tr> & TraitPhantom<BrandsOf<Tr>>;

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

/** One trait, not several intersected, as {@link companion} and `implTrait` take it. */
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

/** Any value implementing a trait, as a constraint. */
export type AnyImpl = TraitPhantom<unknown>;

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
 * The trait's name mapped to its members, with an `Invalid` in place of each one {@link Declarable}
 * rejects. Unconstrained, so that a broken declaration, which does not satisfy {@link AnyTrait}, can
 * be read out.
 */
export type VerdictOf<Tr> = Tr extends TraitDeclaration<{ readonly verdict: infer V }> ? V : never;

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

/** The ones declared {@link Final}: the trait's to implement, and no Val's to replace. */
export type FinalsOf<Tr extends AnyTrait> = {
  [K in keyof MembersOf<Tr>]: MembersOf<Tr>[K] extends { readonly [FinalMark]: true } ? K : never;
}[keyof MembersOf<Tr>];

/** A trait's members as a Val implements them: the receiver first, as in every companion. */
export type Unbound<M, S> = {
  [K in keyof M]: M[K] extends (self: Self, ...args: infer A) => infer R
    ? (self: S, ...args: A) => R
    : never;
};

/** The same members on a {@link Dyn}, where the receiver is already bound. */
export type Bound<M> = {
  [K in keyof M]: M[K] extends (self: Self, ...args: infer A) => infer R
    ? (...args: A) => R
    : never;
};

// The search stops at five levels, the parameter or return type itself being the first. Without the
// bound, a type that refers to itself, such as `Promise` or a linked list, makes it fail with TS2615.
// Self inside more than four nested types is missed.
type HasSelf<T, Depth extends unknown[] = []> = Depth["length"] extends 5
  ? false
  : true extends (T extends unknown ? HasSelfBranch<T, [...Depth, unknown]> : never)
    ? true
    : false;

// A `PromiseLike` is unwrapped rather than searched. Searched through `then`, its `T` appears at the
// callback's parameter, two levels deeper than the unwrapped `T`, so the depth bound reaches two
// fewer levels inside it.
//
// `any` is not `Self`. Without the check, a member returning `Map` is rejected because of
// the `thisArg?: any` parameter of `forEach`.
type HasSelfBranch<T, Depth extends unknown[]> = 0 extends 1 & T
  ? false
  : [T] extends [Self]
    ? true
    : T extends AnyVal
      ? false
      : T extends PromiseLike<infer U>
        ? HasSelf<U, Depth>
        : T extends (...args: infer A) => infer R
          ? true extends HasSelf<R, Depth> | { [I in keyof A]: HasSelf<A[I], Depth> }[number]
            ? true
            : false
          : T extends readonly unknown[]
            ? true extends { [I in keyof T]: HasSelf<T[I], Depth> }[number]
              ? true
              : false
            : T extends object
              ? true extends { [K in keyof T]: HasSelf<T[K], Depth> }[keyof T]
                ? true
                : false
              : false;

/**
 * Rejects a member a Val could not carry: one with `Self` in a parameter after the first, one
 * returning `Self`, and one named after something the library reserves, the trait's own `dyn` included.
 *
 * What wants to return a `Self` is a constructor, and a trait has no brand to seal with. Take
 * the field out through a member instead.
 *
 * Taken over the shape rather than the trait, so {@link Trait} can read it while defining
 * itself. Every check here reads the declaration alone, which is what lets it live in the verdict.
 */
type Declarable<Shape, M extends Members> = {
  // `any` and `never` satisfy the shape's own constraint, so the members report them.
  [K in keyof M]: 0 extends 1 & Shape
    ? Invalid<"a trait's shape cannot be `any` or `never`; write its fields">
    : [Shape] extends [never]
      ? Invalid<"a trait's shape cannot be `any` or `never`; write its fields">
      : string extends K
        ? Invalid<"a trait lists its members by name; write each one">
        : K extends "value"
          ? Invalid<"a trait member cannot take `value`, which a box reads its value through">
          : K extends Reserved
            ? Invalid<"a trait member cannot take a name the library reserves">
            : K extends symbol
              ? Invalid<"a trait member's name must be a string">
              : Record<never, never> extends Pick<M, K>
                ? Invalid<"a trait member cannot be optional; declare it required">
                : M[K] extends (self: infer S, ...args: infer A) => infer R
                  ? [Self] extends [S]
                    ? true extends { [I in keyof A]: HasSelf<A[I]> }[number]
                      ? Invalid<"Self can only be a member's first parameter">
                      : HasSelf<R> extends true
                        ? Invalid<"a trait member cannot return Self">
                        : Omission<M[K]> extends string
                          ? Invalid<Omission<M[K]> & string>
                          : // `infer` reads a generic member with its type parameters filled in, which
                            // the member itself does not accept back.
                            [
                                ((self: S, ...args: A) => R) & { readonly [FinalMark]: true },
                              ] extends [M[K] & { readonly [FinalMark]: true }]
                            ? M[K]
                            : Invalid<"a trait member cannot be generic, because a box gives each member one signature">
                    : Invalid<"a trait member must take `Self` as its first parameter">
                  : M[K];
};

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
export type Dyn<Tr extends OneTrait<Tr> & Agreeing<Tr>> = Boxed<Tr>;

type Boxed<Tr extends OneTrait<Tr>> = Bound<UnionToIntersection<MembersOf<Tr>>> & {
  /** The value the box holds. */
  readonly value: Impl<Tr>;
};

// Read through `infer`: a constraint that passes its own parameter to a conditional is circular.
type Agreeing<Tr> = [Tr] extends [infer X]
  ? X extends AnyTrait
    ? [Disagreeing<X>] extends [never]
      ? unknown
      : Invalid<"two of the traits declare a member of the same name with different signatures">
    : unknown
  : never;

/** A member name that two of the intersected traits declare with different signatures. */
type Disagreeing<Tr extends AnyTrait> = {
  [K in keyof UnionToIntersection<MembersOf<Tr>>]: IsUnion<
    MembersOf<Tr> extends infer M
      ? M extends unknown
        ? K extends keyof M
          ? M[K]
          : never
        : never
      : never
  > extends true
    ? K
    : never;
}[keyof UnionToIntersection<MembersOf<Tr>>];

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

// The names among `Tr`'s traits that declare no members.
type Memberless<Tr extends AnyTrait> = {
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
 *
 * A {@link Final} member is declared `never` rather than left out. Left out, it is only the
 * excess property check that rejects one, and that check reads a fresh object literal alone: a
 * payload taken from an existing value would carry the override straight through.
 */
export type Implement<Tr extends AnyTrait, G, V> = Unbound<Omit<MembersOf<Tr>, keyof G>, V> &
  Partial<Unbound<Pick<MembersOf<Tr>, Exclude<keyof G, FinalsOf<Tr>> & keyof MembersOf<Tr>>, V>> &
  Partial<Record<FinalsOf<Tr>, never>> &
  // A name the companion takes for its own would replace it.
  Partial<Record<Exclude<Wired | "match", keyof MembersOf<Tr>>, never>>;

/**
 * What `Trait.companion` returns, which `impl` adds to and `.build()` closes.
 */
// Interfaces rather than `{ … } & (Open extends true ? { impl } : unknown)`. After `impl` is
// called, that intersection reduces to its first member and loses the alias name, so the emitted
// declaration of an inferred builder repeats the builder in full, nested once per `implAssoc`.
export type TraitBuilder<
  Tr extends LoneTrait<Tr>,
  G = Record<never, never>,
  Open = true,
  A = Record<never, never>,
> = Open extends true ? TraitImplStep<Tr, G, A> : TraitSteps<Tr, G, A, Open>;

/** The steps a {@link TraitBuilder} has in every state. */
export interface TraitSteps<Tr extends LoneTrait<Tr>, G, A, Open> {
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
    fns: () => Grown<keyof A, M> & LooseArity<M> & ThisType<undefined>,
  ) => TraitBuilder<Tr, G, Open, A & Own<M, AssocMembers>>;
}

/** A {@link TraitBuilder} before `impl`. */
export interface TraitImplStep<Tr extends LoneTrait<Tr>, G, A> extends TraitSteps<Tr, G, A, true> {
  /**
   * Implements over the trait the members the function returns. The declaration says which
   * side of the contract implements a member: a Val may replace an ordinary member through
   * `implTrait`, and may not replace one declared {@link Final}.
   *
   * It takes one call. A member calling a {@link Final} sibling references the companion and
   * annotates its return type. A member a Val may replace is not on the companion; see
   * {@link TraitCompanion}.
   *
   * A member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}.
   */
  impl: <H extends Shared<Tr, H>>(
    fns: () => H & Arity<H> & ThisType<undefined>,
  ) => TraitBuilder<Tr, G & H, false, A>;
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

/** One builder state: the `impl` function and the `implAssoc` ones registered so far. */
const builder = (impl?: Step, assoc: Step[] = []): object => ({
  impl: (fns: Step) => builder(fns, assoc),
  implAssoc: (fns: Step) => builder(impl, [...assoc, fns]),
  build: () => ({ ...make(impl?.() ?? {}), ...associated(assoc, {}) }),
});
