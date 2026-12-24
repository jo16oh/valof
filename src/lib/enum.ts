import { dual, type Arity, type LooseArity } from "./dual/index.ts";
import { development } from "./env.ts";
import type {
  EnumKey,
  EnumTypes,
  TagKey,
  TagTypes,
  VariantOptionsKey,
  VariantOptionsTypes,
} from "./keys.ts";
import * as Enum from "./namespace/enum.ts";
import type { Additions, CreatedBy, InputOf, Or, Pluggable, Plugin, StateOf } from "./plugin.ts";
import type {
  AnyImpl,
  AnyTrait,
  BrandsOf,
  Implement,
  MembersOf,
  NamesOf,
  LoneTrait,
  FieldsOf,
  LooseTrait,
  TraitHost,
  DynStep,
  Build,
  MissingOf,
  Unhidden,
  Promised,
  TraitsOf,
  Unbound,
} from "./trait.ts";
import {
  assertVariantPayload,
  attach,
  equals,
  notFixedPoint,
  of,
  register,
  steps,
  type UncheckedVal,
  type AnyFn,
  type AnyVal,
  type Argumentless,
  type CheckedCreate,
  type CheckedReturn,
  type AssocMembers,
  type CallBuildFirst,
  type CompanionMembers,
  type Complete,
  type HiddenBy,
  type Own,
  type Shown,
  type Checked,
  type Code,
  type Fits,
  type Unfit,
  type DeepReadonly,
  type DraftFor,
  type Listed,
  type Invalid,
  type IsOneLiteral,
  type OneLiteral,
  type IsUnion,
  type OneList,
  type Options,
  type Passes,
  type Prior,
  type PatchFn,
  type Private,
  type IsRec,
  type Primitive,
  type Registered as Steps,
  type Synchronous,
  type HidesKey,
  type ReadsAny,
  type Takes,
  type UnpatchablePhantom,
  type UnpatchableKeys,
  type Unsealed,
  type Wired,
} from "./val.ts";

/**
 * The key that holds an enum companion's `match` on a tag string, and its `key`:
 * `Command[Tag].match(tag, handlers)`.
 */
export const Tag: unique symbol = Symbol();

/**
 * The key of the handler `match` runs for the variants that have no handler of their own, like `_`.
 * In an enum with a variant named `_`, `_` is that variant's handler, and only this key handles the
 * rest.
 *
 * ```ts
 * Shape.match(shape, { Circle: (c) => c.r, [Otherwise]: (rest) => rest.side });
 * ```
 */
export const Otherwise: unique symbol = Symbol();

/** Type-only carrier for the tag name. Private and protected members stay out of `keyof`. */
declare class TagPhantom<T extends string> {
  private readonly [TagKey]: T;
  /** Declaration emit erases private field types; protected keeps the name recoverable. */
  protected readonly [TagTypes]: T;
}

/**
 * The name of the tag field, intersected into what every variant holds. The default is `_tag`.
 *
 * ```ts
 * type Event = Enum<"Event", { Click: { x: number }; Key: { code: string } }, Tag<"kind">>;
 * const Event = Enum.companion<Event>().tag("kind").build();
 * ```
 *
 * The tag is real data and crosses the wire, so you can customize the name when an API already has
 * one.
 */
export type Tag<T extends OneLiteral<T, "the tag's name must be one string literal">> =
  TagPhantom<T>;

/**
 * Type-only nominal identity carrying the whole declaration, so a companion can read the
 * variants, the shared fields, the traits and the tag name back off the union.
 */
// Exported for the same reason as `Phantom` in `val.ts`.
export declare class EnumPhantom<K, V, S, Tr, Tg, VT> {
  private readonly [EnumKey]: [K, V, S, Tr, Tg, VT];
  /** Declaration emit erases private field types; protected keeps the type arguments recoverable. */
  protected readonly [EnumTypes]: [K, V, S, Tr, Tg, VT];
}

/** Every enum, as a constraint. A broken declaration does not satisfy it. */
// A broken declaration fails this one constraint, so the companion and `match` need no check of
// their own.
export type AnyEnum = AnyVal &
  EnumPhantom<string, Record<string, object>, object, AnyTrait, string, Record<string, AnyTrait>>;

/** The declaration's own keys, which are the variants and nothing else. {@link Fault} rejects a numeric or symbol key. */
type VariantKeys<D> = Extract<keyof D, string | number>;

/** A variant's fields, with the ones its traits require. */
type FieldsIn<P> = [P] extends [LooseTrait]
  ? Unshared<Pick<P, keyof P>, KeysOf<FieldsOf<P>>> & FieldsOf<P>
  : P;

type VariantsIn<D> = { [N in VariantKeys<D>]: FieldsIn<D[N]> };

type VariantTraitsIn<D> = { [N in VariantKeys<D>]: TraitsIn<D[N]> };

type TagIn<X> = [X] extends [TagPhantom<infer T>] ? T : "_tag";

/** `T`, or a placeholder where it is not one literal, so a broken name or tag reports its own fault. */
type Literal<T extends string> = IsOneLiteral<T> extends true ? T : "?";

/** `any` and `never`, which take every branch of a conditional or none. */
type Loose<T> = 0 extends 1 & T ? true : [T] extends [never] ? true : false;

/** The variants to build, with a placeholder for `any` and `never`, so the brand reports them alone. */
type Built<D> = Loose<D> extends true ? { "?": Record<never, never> } : D;

/** The third type argument, with nothing in place of `any` and `never`, for the same reason. */
type SharedArg<X> = Loose<X> extends true ? Record<never, never> : X;

/** The fields every variant holds, with the ones the enum's traits require. */
type SharedIn<X> = [TraitsIn<X>] extends [never]
  ? SharedWritten<X>
  : Unshared<SharedWritten<X>, KeysOf<FieldsOf<TraitsIn<X>>>> & FieldsOf<TraitsIn<X>>;

/** The shared fields the declaration writes. An `Impl` stays whole, so the payload rules reject it. */
type SharedWritten<X> = [X] extends [AnyImpl] ? X : Pick<X, keyof X>;

type TraitsIn<X> = X extends LooseTrait ? X : never;

/** The traits the enum declares and the ones one variant declares, either of which may be none. */
type Joined<A, B> = [A] extends [never] ? B : [B] extends [never] ? A : A & B;

type TraitNames<Tr> = [Tr] extends [never] ? never : Tr extends AnyTrait ? NamesOf<Tr> : never;

/**
 * Why this declaration cannot stand, or `never`. Read from the type arguments alone, so it lives in
 * the brand position (notes §11.2).
 */
type Fault<K extends string, D, X, S, Tr extends AnyTrait, Tg extends string> =
  | (IsOneLiteral<K> extends false ? "an enum's name must be one string literal" : never)
  | SharedFault<X, S, Tr, Tg>
  | VariantFault<D, Tr, Tg, SharedKeys<SharedArg<X>>>;

/** The faults the third type argument alone carries. */
type SharedFault<X, S, Tr extends AnyTrait, Tg extends string> =
  Loose<X> extends true
    ? "the third type argument cannot be `any` or `never`; two `Tag`s intersect to `never`"
    : SharedFaults<X, S, Tr, Tg>;

// Checked before `SharedRecordFaults`, which reads the shared fields as a record of fields. `[X]
// extends [AnyVal]` matches an enum too, since an enum is a union of Vals.
type SharedFaults<X, S, Tr extends AnyTrait, Tg extends string> = [X] extends [AnyVal]
  ? "the shared fields cannot be a Val or an enum; write its fields"
  : [X] extends [Primitive | ReadonlyArray<unknown>]
    ? "the shared fields must be a record of fields"
    : IsRec<X> extends true
      ? "the shared fields cannot be a `Rec`; write its fields"
      : [TraitsIn<X>] extends [never]
        ? SharedRecordFaults<X, S, Tr, Tg>
        : [FieldsOf<TraitsIn<X>>] extends [never]
          ? "the traits' shapes contradict each other; no payload holds them all"
          : SharedRecordFaults<X, S, Tr, Tg>;

type SharedRecordFaults<X, S, Tr extends AnyTrait, Tg extends string> =
  | (IsUnion<X> extends true ? "the shared fields cannot be a union" : never)
  | (IsOneLiteral<Tg> extends false ? "the tag's name must be one string literal" : never)
  | (string extends keyof S
      ? "the shared fields cannot be keyed by any string; hold a `Val.Record` in a field"
      : IsOneLiteral<Tg> extends true
        ? Tg extends keyof S
          ? "the tag cannot take the name of a shared field"
          : never
        : never)
  | ([keyof X & KeysOf<FieldsOf<Tr>>] extends [never]
      ? never
      : `the shared fields cannot redeclare the trait's field ${Code<(keyof X & KeysOf<FieldsOf<Tr>>) & string>}; the trait already adds it`)
  | ("match" extends MemberNames<Tr> ? "a trait member cannot take the name `match`" : never);

/** The faults of the variants, read against what the third type argument declares. */
type VariantFault<D, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> =
  Loose<D> extends true
    ? "an enum's variants cannot be `any` or `never`"
    : VariantsFault<D, Tr, Tg, Held>;

type VariantsFault<D, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> =
  | ([VariantKeys<D>] extends [never] ? "an enum needs a variant" : never)
  | ([Extract<keyof D, symbol>] extends [never] ? never : "a variant's name must be a string")
  | {
      [N in VariantKeys<D>]: IsOneLiteral<`${N}`> extends false
        ? "a variant's name must be one string literal"
        : N extends number
          ? "a variant's name must be a string"
          : [D[N]] extends [AnyVal]
            ? "a variant's payload cannot be a Val; write its fields"
            : IsRec<D[N]> extends true
              ? "a variant's payload cannot be a `Rec`; write its fields"
              : Contradicting<D[N]> extends true
                ? "the traits' shapes contradict each other; no payload holds them all"
                : // `string & {}` extends `object`.
                  [D[N]] extends [Primitive]
                  ? "a variant's payload must be a record of fields"
                  : [D[N]] extends [object]
                    ? [D[N]] extends [ReadonlyArray<unknown>]
                      ? "a variant's payload must be a record of fields"
                      : string extends keyof D[N]
                        ? "a variant's payload cannot be keyed by any string; hold a `Val.Record` in a field"
                        : IsOneLiteral<Tg> extends true
                          ? Tg extends keyof FieldsIn<D[N]>
                            ? "the tag cannot take the name of a field the payload holds"
                            : SharedRedeclared<D[N], Tr, Held>
                          : SharedRedeclared<D[N], Tr, Held>
                    : "a variant's payload must be a record of fields";
    }[VariantKeys<D>]
  // The companion reads a member first, so the type would show the library's and run the member.
  | ([MemberNames<Tr> & VariantKeys<D>] extends [never]
      ? never
      : "a trait member cannot take a variant's name");

/** Whether the traits a variant declares have shapes no payload holds together. */
type Contradicting<P> = [TraitsIn<P>] extends [never]
  ? false
  : [FieldsOf<TraitsIn<P>>] extends [never]
    ? true
    : false;

// A narrower type belongs under a key of its own. It reads the keys alone, because reading a shared
// field that holds a `Rec` would resolve the enum being declared.
type SharedRedeclared<P, Tr extends AnyTrait, Held extends PropertyKey> = [keyof P & Held] extends [
  never,
]
  ? VariantTraitFault<P, Tr>
  : `a variant cannot redeclare the shared field ${Code<(keyof P & Held) & string>}; give the variant's field another key`;

// `P` without the keys in `Held`, where it declares them. A declaration that redeclares a field is
// rejected. This keeps one declaration of the field, because two would resolve each other where
// both hold a `Rec`.
type Unshared<P, Held extends PropertyKey> = [keyof P & Held] extends [never] ? P : Omit<P, Held>;

/** The keys every variant holds: the shared fields and the ones the enum's traits require. */
type SharedKeys<X> = keyof X | KeysOf<FieldsOf<TraitsIn<X>>>;

// A primitive shape holds no field, so its members are not keys a variant could redeclare.
type KeysOf<T> = T extends Primitive ? never : T extends unknown ? keyof T : never;

// `dyn` picks the implementation by the companion it is passed, so the enum's and the variant's
// would answer the same call differently.
type VariantTraitFault<P, Tr extends AnyTrait> = [
  TraitNames<Tr> & TraitNames<TraitsIn<P>>,
] extends [never]
  ? never
  : "a variant cannot declare a trait the enum declares";

// The faults as constraints, so the type argument reports them. The brand repeats them for `any`
// and `never`, which satisfy every constraint. Each reads its argument through `infer`, as
// `OneLiteral` does: passing it to a conditional in its own constraint is circular (TS2313).
// The payload rules apply to each variant's fields and to the shared fields, as `Val`'s constraint
// applies them to a payload. The variants are read against the shared fields and the traits only
// where neither argument has a fault. Each argument reports its own fault.
export type DeclarableVariants<D, X> = [D] extends [infer V]
  ? [SharedArg<X>] extends [infer Y]
    ? Faulted<
        [SharedFault<Y, SharedIn<Y>, TraitsIn<Y>, TagIn<Y>>] extends [never]
          ? VariantFault<V, TraitsIn<Y>, TagIn<Y>, SharedKeys<Y>> extends infer F
            ? [F] extends [never]
              ? Disagreeing<V, Y>
              : F
            : never
          : // Read without the shared fields, whose fault the third type argument reports. TypeScript reports only the first argument that fails, and a Val's or a primitive's members would read as shared keys here.
            VariantFault<V, never, TagIn<Record<never, never>>, never>
      > & {
        [N in VariantKeys<V>]: Checked<Written<V[N]>>;
      }
    : object
  : object;

// Returns one `Invalid`, because two `Invalid`s with different text intersect to `never`, and the
// error would show `never`, not the fault.
export type DeclarableShared<X> = [X] extends [infer Y]
  ? [SharedFault<Y, SharedIn<Y>, TraitsIn<Y>, TagIn<Y>>] extends [infer F]
    ? [F] extends [never]
      ? object & Checked<Written<Y>>
      : Invalid<F & string>
    : never
  : object;

type Faulted<F> = [F] extends [never] ? object : Invalid<F & string>;

/**
 * Where a variant's fields, with the shared ones, leave a field no value fits, or disagree with the
 * traits the variant holds.
 */
type Disagreeing<D, X> = {
  [N in VariantKeys<D>]: Disagreement<
    Written<D[N]> & SharedWritten<X>,
    Joined<TraitsIn<X>, TraitsIn<D[N]>>
  >;
}[VariantKeys<D>];

type Disagreement<T, Tr extends AnyTrait> = [Unfit<T>] extends [never]
  ? Fits<T, Tr> extends infer F
    ? F extends string
      ? F
      : never
    : never
  : `no value fits ${Code<Unfit<T> & string>}`;

/** The fields a declaration writes, without the ones its traits add. An `Impl` stays whole, so the rules reject it. */
type Written<P> = [P] extends [AnyImpl] ? P : [P] extends [LooseTrait] ? Pick<P, keyof P> : P;

/** Every trait's member names. `keyof` over their union would keep only the shared ones. */
type MemberNames<Tr extends AnyTrait> =
  MembersOf<Tr> extends infer M ? (M extends unknown ? keyof M : never) : never;

// The fault is placed in the brand the phantom carries, never at the top level of `Enum`. An alias
// whose top level is a conditional loses its name once it resolves, and a consumer's `.d.ts`
// then expands the union onto val.ts's `Phantom`. While `Phantom` was private, that was TS4094 on
// the one line `export const Shape = Enum.companion<Shape>().build()`.
type Named<K extends string, D, X, S, Tr extends AnyTrait, Tg extends string> = [
  Fault<K, D, X, S, Tr, Tg>,
] extends [never]
  ? K
  : Invalid<Fault<K, D, X, S, Tr, Tg>>;

/**
 * A closed set of variants, declared as one record and derived into their union. Each variant is
 * a Val of its own, branded `` `${K}.${Name}` ``, holding its own payload plus the shared fields
 * plus the tag.
 *
 * ```ts
 * type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
 * const Shape = Enum.companion<Shape>().build();
 * ```
 *
 * The third argument is what every variant holds: shared fields, traits, the tag's name, or all
 * of them intersected. A trait intersected into one variant's payload is that variant's alone.
 *
 * ```ts
 * type Shape = Enum<"Shape", { Circle: { r: number } & Round }, Tag<"kind"> & { id: string }>;
 * ```
 */
type Enum<
  K extends OneLiteral<K, "an enum's name must be one string literal">,
  D extends object & DeclarableVariants<D, X>,
  // No `object &` here, because a primitive intersected with `object` resolves to `never`, and the
  // error would show `never`, not the fault.
  X extends DeclarableShared<X> = Record<never, never>,
> = {
  [N in VariantKeys<Built<D>>]: UncheckedVal<
    Literal<`${K}.${N}`>,
    // Built as `VariantOf` builds it. The fields the traits add are left out, because the check
    // would report them as redeclared.
    Unshared<
      FieldsIn<Unshared<Built<D>[N], SharedKeys<SharedArg<X>>>> & SharedIn<SharedArg<X>>,
      KeysOf<FieldsOf<Joined<TraitsIn<SharedArg<X>>, TraitsIn<Built<D>[N]>>>>
    > & { [P in Literal<TagIn<SharedArg<X>>>]: N },
    Joined<TraitsIn<SharedArg<X>>, TraitsIn<Built<D>[N]>>,
    true
  >;
  // Outside the indexed access, so the intersection is the alias's own. One variant indexes out a
  // member type, which has no alias, and a consumer's `.d.ts` would expand it onto the private
  // phantoms (TS4094).
}[VariantKeys<Built<D>>] &
  EnumPhantom<
    Named<K, D, X, SharedIn<SharedArg<X>>, TraitsIn<SharedArg<X>>, TagIn<SharedArg<X>>>,
    VariantsIn<D>,
    SharedIn<SharedArg<X>>,
    TraitsIn<SharedArg<X>>,
    TagIn<SharedArg<X>>,
    VariantTraitsIn<D>
  >;

export { Enum };

/** Read through the class, since a private key is unreachable by an index. */
type Declared<E> =
  E extends EnumPhantom<infer K, infer V, infer S, infer Tr, infer Tg, infer VT>
    ? { name: K; variants: V; shared: S; traits: Tr; tag: Tg; variantTraits: VT }
    : never;

/**
 * The enum's own name, which every variant's brand is derived from.
 */
export type NameOf<E extends AnyEnum> = Declared<E>["name"] & string;

/**
 * The declared variants, as the record they were written in.
 */
export type VariantsOf<E extends AnyEnum> = Declared<E>["variants"];

/**
 * The fields every variant holds.
 */
export type SharedOf<E extends AnyEnum> = Declared<E>["shared"];

/**
 * The name of the tag field.
 */
export type TagOf<E extends AnyEnum> = Declared<E>["tag"] & string;

type DeclaredTraits<E extends AnyEnum> = Extract<Declared<E>["traits"], AnyTrait>;

type OwnTraits<E extends AnyEnum, N extends keyof VariantsOf<E>> = Extract<
  Declared<E>["variantTraits"][N],
  AnyTrait
>;

/** One variant of the union. */
// The top level is an intersection rather than an `Extract`, which is the same type and a different
// hover: `Extract` resolves and the alias name goes with it, so an error prints the expanded
// intersection.
export type VariantOf<E extends AnyEnum, N extends keyof VariantsOf<E>> = UncheckedVal<
  `${NameOf<E>}.${N & string}`,
  Unshared<
    VariantsOf<E>[N] & SharedOf<E>,
    KeysOf<FieldsOf<Joined<DeclaredTraits<E>, OwnTraits<E, N>>>>
  > & { [P in TagOf<E>]: N & string },
  Joined<DeclaredTraits<E>, OwnTraits<E, N>>,
  true
> &
  EnumPhantom<
    NameOf<E>,
    VariantsOf<E>,
    SharedOf<E>,
    DeclaredTraits<E>,
    TagOf<E>,
    Declared<E>["variantTraits"]
  >;

/**
 * What a variant's `create` takes: its payload and the shared fields, without the tag. Its seal
 * takes this with the tag.
 */
// Built from the declaration rather than from the variant. `SeedOf<VariantOf<E, N> & AnyVal>`
// reads `unknown` off the second phantom and collapses to `{}`, which leaves `patch` accepting
// anything.
export type SeedFor<E extends AnyEnum, N extends keyof VariantsOf<E>> = DeepReadonly<
  VariantsOf<E>[N] & SharedOf<E>,
  true
>;

/** One variant's payload with its tag. */
// The tag goes in before the payload is read, so a variant with no fields is not an empty object.
type Tagged<E extends AnyEnum, N extends keyof VariantsOf<E>> = DeepReadonly<
  VariantsOf<E>[N] & SharedOf<E> & { readonly [P in TagOf<E>]: N & string },
  true
>;

/**
 * A tagged payload of any one variant `E` holds. `seal` on the enum reads the variant from the tag.
 */
export type SealedPayload<E extends AnyEnum> = E extends AnyEnum ? Tagged<E, HeldTag<E>> : never;

/** The tag of one variant. {@link VariantsOf} of it still lists every variant the enum declares. */
type HeldTag<E extends AnyEnum> = keyof VariantsOf<E> & E[TagOf<E> & keyof E];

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

type EnumArms<E extends AnyEnum, K extends PropertyKey> = Arms<
  Handlers<E>,
  K,
  (rest: Exclude<E, Record<TagOf<E>, K>>) => unknown,
  "this enum has no such variant"
>;

type TagArms<T extends PropertyKey, K extends PropertyKey, Stray> = Arms<
  { [N in T]: () => unknown },
  K,
  () => unknown,
  Stray
>;

/** What a registered seal hands back. The library never inspects it. */
type Returned<F> = F extends (...args: never[]) => infer R ? R : never;

/** A gate and the same gate without the copy. See `Val`'s `seal`. */
type Creates<A extends unknown[], R> = ((...args: A) => R) & {
  /** The same, without copying the payload. */
  nocopy: (...args: A) => R;
};

/**
 * One variant's seal. It takes the payload a value holds, tag included, so it can check the tag
 * the way it checks any other field. The seal it receives brands the payload and copies it.
 */
type VariantSealImpl<E extends AnyEnum, N extends keyof VariantsOf<E>> = (
  value: Tagged<E, N>,
  seal: (value: Tagged<E, N>) => VariantOf<E, N>,
) => unknown;

/**
 * The seal's parameter may be wider than the payload, so a schema library can validate it, but
 * not so wide that it accepts a wire format. `S` is the seal the step expects. See `Val`'s
 * `implSeal`.
 */
type CheckedSeal<S extends (...args: never[]) => unknown, A extends readonly unknown[], R> = ((
  ...args: A
) => R) extends S
  ? Synchronous<
      R,
      [string] extends [A[0]]
        ? Invalid<"a seal takes the payload, not a wire format; decode before sealing">
        : HidesKey<
            A[0],
            ReadsAny<A[0]> extends true
              ? Invalid<"type the parameter `Record<string, unknown>`, so each value reads as `unknown`">
              : unknown
          >
    >
  : // See `CheckedSeal` in `val.ts`.
    (
      ...args: Parameters<S>
    ) => Invalid<"a seal is one function taking the payload, and the default seal alone after it">;

/** A list a variant's options sit in. See {@link VariantOptions}. */
declare class VariantOptionsPhantom<N extends string, L> {
  private readonly [VariantOptionsKey]: [N, L];
  /** Declaration emit erases private field types; protected keeps the type arguments recoverable. */
  protected readonly [VariantOptionsTypes]: [N, L];
}

/**
 * The options one variant takes, in the list after the enum. The enum's own options cover every variant, and these add to them. A member's name in the enum's
 * `Private` hides the enum's member alone.
 *
 * ```ts
 * const Order = Enum.companion<Order, [
 *   Unpatchable<"id">, // every variant holding `id`
 *   VariantOptions<"Shipped", [Unpatchable<"shippedAt">]>,
 * ]>().build();
 * ```
 *
 * `Private<"seal">` is set on the enum alone, because `Order.seal` builds any variant from its tag.
 * In one variant's list, `Private` takes `"create"`, `"fromRaw"` and the variant's own members.
 */
export type VariantOptions<
  N extends string,
  L extends Options & OneList<L>,
> = VariantOptionsPhantom<N, L>;

/** Every key some variant's seal takes. */
type AnyKey<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: keyof SeedFor<E, N>;
}[keyof VariantsOf<E>] &
  string;

/** What the list after the enum accepts. */
type EnumOption<E extends AnyEnum> =
  | Private<string>
  | UnpatchablePhantom<AnyKey<E>>
  | {
      [N in keyof VariantsOf<E>]: VariantOptionsPhantom<
        N & string,
        readonly (Private<string> | UnpatchablePhantom<keyof SeedFor<E, N> & string>)[]
      >;
    }[keyof VariantsOf<E>];

type ListFor<O extends Options, N> = O[number] extends infer X
  ? X extends VariantOptionsPhantom<infer M, infer L extends Options>
    ? M extends N
      ? L
      : never
    : never
  : never;

/** The keys `patch` leaves out on one variant: the enum's, and the variant's own. */
type Unpatched<O extends Options, N> = UnpatchableKeys<O> | UnpatchableKeys<ListFor<O, N>>;

/** The names hidden on variant `N`: those in its own list, and the enum's `create` and `fromRaw`. */
type HiddenOn<O extends Options, N> =
  | HiddenBy<ListFor<O, N>>
  | (HiddenBy<O> & ("create" | "fromRaw"));

/** What one variant's builder state holds under `` `${N}:${K}` ``, or `D` where nothing does. */
type At<VM, N extends string, K extends string, D = undefined> = `${N}:${K}` extends keyof VM
  ? unknown extends VM[`${N}:${K}`]
    ? D
    : VM[`${N}:${K}`]
  : D;

/** What a variant's gates return: its seal's return, or the variant. */
type Sealed<E extends AnyEnum, N extends keyof VariantsOf<E>, F> = [F] extends [undefined]
  ? VariantOf<E, N>
  : Returned<F>;

/** The public face of `create`: its own arguments, and whatever the seal returns. */
type CreateMethod<E extends AnyEnum, N extends keyof VariantsOf<E>, C, R> = [C] extends [undefined]
  ? {
      /**
       * Writes the tag and passes the payload to `seal`, so it returns whatever the seal returns.
       * The tag is minted here, the way `.implCreate` mints what it generates.
       */
      create: Creates<[payload: SeedFor<E, N>], R>;
    }
  : {
      /**
       * Creates a payload and seals it, so it returns whatever the seal returns. With
       * `.implCreate.noseal`, returns the variant.
       */
      create: [C] extends [Unsealed]
        ? Creates<[], VariantOf<E, N>>
        : Creates<C extends (...args: infer A) => unknown ? A : never, R>;
    };

/**
 * A variant's frame on a companion: `seal`, `create`, `patch`, and the members its steps
 * registered.
 *
 * The seal takes the tag, which `create` writes. `patch` cannot reach it, the way `Unpatchable`
 * excludes a key from `patch`.
 *
 * {@link Private} removes `seal`, `fromRaw`, `create` or one of the variant's own members. `create`
 * may be the default one or one `.implCreate` registered.
 *
 * What the seal produces arrives as `R` rather than being read off `F` at each member: one
 * instantiation for the frame instead of one per signature.
 */
type Framed<
  E extends AnyEnum,
  N extends keyof VariantsOf<E>,
  O extends Options,
  R,
  C,
  T,
  A,
  U = Unpatched<O, N>,
> = Prior<VariantOf<E, N>, Shown<T, HiddenOn<O, N>>, Shown<A, HiddenOn<O, N>>> &
  ("create" extends HiddenOn<O, N> ? unknown : CreateMethod<E, N, C, R>) &
  ("seal" extends HiddenBy<O> ? unknown : VariantSeal<E, N, R>) &
  VariantPatch<E, N, R, U> &
  TraitHost &
  VariantDyn<VariantOf<E, N>, TraitNames<DeclaredTraits<E>>>;

// A variant's `dyn`, for the traits it declares on its own. The enum's companion boxes the rest.
type VariantDyn<V, Shared> = [Promised<V, Shared>] extends [never]
  ? unknown
  : {
      readonly dyn: DynStep<
        V,
        Exclude<TraitsOf<V>, Shared>,
        "the enum declares this trait, so box it through the enum: `Enum.dyn<Trait>(value)`",
        "the enum and the variant each declare some of these traits; box them separately"
      >;
    };

type VariantSeal<E extends AnyEnum, N extends keyof VariantsOf<E>, R> = {
  /**
   * The single gate a payload of this variant passes. `create` and `patch` go through it, except
   * that a `create` registered with `.implCreate.noseal` skips it in production.
   */
  seal: Creates<[payload: Tagged<E, N>], R>;
};

type VariantPatch<E extends AnyEnum, N extends keyof VariantsOf<E>, R, U> = {
  /** Derives through the same seal. See {@link Patch}. */
  patch: PatchFn<VariantOf<E, N>, R, SeedFor<E, N>, U & keyof SeedFor<E, N>>;
};

// The members one variant's steps registered. See `Prior` in `val.ts`.
type VariantPrior<E extends AnyEnum, VM, N extends keyof VariantsOf<E> & string> = Prior<
  VariantOf<E, N>,
  At<VM, N, "members", Record<never, never>>,
  At<VM, N, "assoc", Record<never, never>> & At<VM, N, "raw", Record<never, never>>
>;

/**
 * What a variant's step's function receives: its `seal`, `create` and `patch`, private or not, and
 * the members its earlier steps registered.
 */
export type VariantSupplied<
  E extends AnyEnum,
  O extends Options,
  VM,
  N extends keyof VariantsOf<E> & string,
  R = Sealed<E, N, At<VM, N, "seal">>,
> = VariantPrior<E, VM, N> &
  CreateMethod<E, N, At<VM, N, "create">, R> &
  VariantSeal<E, N, R> &
  VariantPatch<E, N, R, Unpatched<O, N>>;

export type Frame<
  E extends AnyEnum,
  O extends Options,
  VM,
  N extends keyof VariantsOf<E> & string,
> = Framed<
  E,
  N,
  O,
  Sealed<E, N, At<VM, N, "seal">>,
  At<VM, N, "create">,
  At<VM, N, "members", Record<never, never>>,
  At<VM, N, "assoc", Record<never, never>> & At<VM, N, "raw", Record<never, never>>
>;

// Why `build` rejects the chain: a trait that the enum, or a variant on its own, declares and does not
// implement.
type EnumMissing<E extends AnyEnum, O extends Options, VM, M, A> =
  | Unhidden<HiddenBy<O>, "seal" | "create" | "fromRaw" | Exclude<keyof M | keyof A, Promised<E>>>
  | {
      [N in keyof VariantsOf<E> & string]: Unhidden<
        HiddenBy<ListFor<O, N>>,
        "create" | "fromRaw" | Exclude<VariantNames<VM, N>, Promised<VariantOf<E, N>>>,
        `${N}.`
      >;
    }[keyof VariantsOf<E> & string]
  | MissingOf<E, M, Exclude<TraitsOf<E>, TraitNames<DeclaredTraits<E>>>>
  | {
      [N in keyof VariantsOf<E> & string]: MissingOf<
        VariantOf<E, N>,
        At<VM, N, "members">,
        TraitNames<DeclaredTraits<E>>,
        `${N}.`
      >;
    }[keyof VariantsOf<E> & string];

/**
 * Rejects a name an earlier step registered, as `Grown` does, and a trait member's name, because the
 * companion and `dyn` would still call the trait's.
 */
// One type gives both messages, because two messages intersect to `never`.
type Unclaimed<E extends AnyEnum, M, Taken> = M & {
  [K in keyof M]: K extends MemberNames<Declared<E>["traits"]>
    ? Invalid<"a trait the enum declares answers to this name">
    : K extends Taken
      ? Invalid<"this name is already taken">
      : unknown;
};

/**
 * What `.impl` accepts. A variant's name is reserved: a member taking one would shadow the
 * variant.
 */
type UnionMembers<E extends AnyEnum> = CompanionMembers<E> &
  Partial<Record<(keyof VariantsOf<E> & string) | "match", never>>;

/** What `.implAssoc` on the union accepts. Its names are reserved as `.impl`'s are. */
type UnionAssoc<E extends AnyEnum> = AssocMembers &
  Partial<Record<(keyof VariantsOf<E> & string) | "match", never>>;

/** Dispatches on the tag. See {@link EnumCompanion.match}. */
type Match<E extends AnyEnum> = {
  <K extends PropertyKey, H>(handlers: EnumArms<E, K> & H): (value: E) => Returned<H[keyof H]>;
  <K extends PropertyKey, H>(value: E, handlers: EnumArms<E, K> & H): Returned<H[keyof H]>;
};

/** Every field some variant declares. */
type VariantFields<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: keyof VariantsOf<E>[N];
}[keyof VariantsOf<E>];

/**
 * A tagged payload that holds no other variant's field. TypeScript accepts an object whose tag is a
 * union wherever each of the tag's values fits, so one holding every variant's fields would pass
 * {@link SealedPayload} and keep the fields the selected variant does not declare.
 */
type Exclusive<E extends AnyEnum> = {
  [N in keyof VariantsOf<E>]: Tagged<E, N> & {
    readonly [K in Exclude<VariantFields<E>, keyof VariantsOf<E>[N]>]?: never;
  };
}[keyof VariantsOf<E>];

/** What an enum dispatches on a tag alone, under {@link Tag}. */
export type ByTag<E extends AnyEnum> = {
  /**
   * Dispatches on a tag that arrives without its payload. Every tag the argument's type allows needs
   * a handler, or `_` or {@link Otherwise} covers the rest. A handler takes no argument.
   *
   * ```ts
   * Command[Tag].match(input.tag, {
   *   New: () => Command.New.create({ name: input.args[0] ?? "" }),
   *   Rename: () => Command.Rename.create({ from: input.args[0] ?? "", to: input.args[1] ?? "" }),
   *   Check: () => Command.Check.create({}),
   * });
   * ```
   */
  readonly match: {
    // `H` comes first in the intersection. After it, `TagArms` can raise TS2577 on its own
    // declaration, depending on the order TypeScript checks the files in (notes §15.2).
    // The data-last form takes every tag, since the tag arrives after the handlers.
    <K extends PropertyKey, H>(
      handlers: H & TagArms<keyof VariantsOf<E>, K, "the enum has no such variant">,
    ): (tag: keyof VariantsOf<E>) => Returned<H[keyof H]>;
    <T extends keyof VariantsOf<E>, K extends PropertyKey, H>(
      tag: T,
      handlers: H & TagArms<T, K, "the tag never takes this value">,
    ): Returned<H[keyof H]>;
  };
  /**
   * The name of the tag field, for a schema library that asks for the discriminator:
   * `z.discriminatedUnion(Command[Tag].key, [...])`.
   */
  readonly key: TagOf<E>;
};

/**
 * An enum's members: one frame per variant, `match`, `seal`, and whatever the steps registered.
 *
 * Inferred, not written: it is exported so your own declarations can name it.
 */
export type EnumCompanion<
  E extends AnyEnum,
  O extends Options = [],
  VM = Record<never, never>,
  M = Record<never, never>,
  F = undefined,
  C = undefined,
  A = Record<never, never>,
> = {
  [N in keyof VariantsOf<E>]: Frame<E, O, VM, N & string>;
} & EnumPrior<E, Shown<M, HiddenBy<O>>, Shown<A, HiddenBy<O>>> &
  ("seal" extends HiddenBy<O> ? unknown : EnumSeal<E, VM, F>) &
  ("create" extends HiddenBy<O> ? unknown : EnumCreate<E, VM, F, C>) & {
    /**
     * Dispatches on the tag. Every variant needs a handler, so adding one to the declaration
     * fails here rather than falling through at run time. `_` handles the variants that have no
     * handler of their own, narrowed to them, and is a type error beside a handler for every
     * variant. {@link Otherwise} does the same, and is the only one that handles the rest where a
     * variant is named `_`.
     */
    // The return type is the handlers' union: taking it as a type argument of its own would fix
    // it to the first handler and reject the rest.
    match: Match<E>;
    readonly [Tag]: ByTag<E>;
  } & TraitHost &
  ([Unimplemented<DeclaredTraits<E>, never>] extends [never]
    ? unknown
    : {
        readonly dyn: DynStep<
          E,
          TraitNames<DeclaredTraits<E>>,
          "a variant declares this trait, so box it through the variant: `Enum.[Variant].dyn<Trait>(value)`",
          "the enum and the variant each declare some of these traits; box them separately"
        >;
      });

type EnumSeal<E extends AnyEnum, VM, F> = {
  /**
   * Reads the tag, selects that variant, and passes the payload to its seal. With `.implSeal`, the
   * enum's seal runs first, and its return is what this returns. Without one, the return is the
   * variants' seals' returns, as a union.
   */
  seal: [F] extends [undefined]
    ? (payload: Exclusive<E>) => Dispatched<E, VM>
    : (value: F extends (value: infer V, ...rest: never[]) => unknown ? V : never) => Returned<F>;
};

type EnumCreate<E extends AnyEnum, VM, F, C> = [C] extends [undefined]
  ? unknown
  : {
      /**
       * Creates a tagged payload and passes it to `seal`, so it returns what `seal` returns. With
       * `.implCreate.noseal`, returns the variant.
       */
      create: C extends Unsealed & { payload: infer P }
        ? () => Extract<E, Record<TagOf<E>, P[TagOf<E> & keyof P]>>
        : (
            ...args: C extends (...args: infer A) => unknown ? A : never
          ) => [F] extends [undefined] ? Dispatched<E, VM> : Returned<F>;
    };

// What a step of the enum's own receives: `seal`, `create`, and the members its earlier steps
// registered.
type EnumSupplied<E extends AnyEnum, VM, M, F, C, A> = EnumSeal<E, VM, F> &
  EnumCreate<E, VM, F, C> &
  EnumPrior<E, M, A>;

type EnumPrior<E extends AnyEnum, M, A> = Prior<E, Omit<M, "match" | keyof VariantsOf<E>>, A>;

/** The steps the enum's own part of the chain has taken. See `Taken` in `val.ts`. */
type EnumTaken = "implSeal" | "implCreate" | "members";

/** The steps one variant has taken, read off the builder's state. */
type VariantTaken<VM, N extends string> = {
  [S in keyof VariantStep]: At<VM, N, S> extends undefined ? never : VariantStep[S];
}[keyof VariantStep];

/** Each step, under the name the builder's state records it by. */
interface VariantStep {
  seal: "implSeal";
  create: "implCreate";
  members: "members";
  assoc: "members";
}

// The member names of the declared traits a plugin does not implement. The plugin may not use them
// for its own members.
export type Unimplemented<Tr, Done, N = TraitNames<Tr>> = N extends Done
  ? never
  : keyof BrandsOf<Tr>[N & keyof BrandsOf<Tr>];

/** The names one variant's members and `implAssoc` took, which a later step may not take again. */
type VariantNames<VM, N extends string> =
  | keyof At<VM, N, "members", Record<never, never>>
  | keyof At<VM, N, "assoc", Record<never, never>>
  | keyof At<VM, N, "raw", Record<never, never>>;

/** What `seal` on the enum hands back once it selects a variant: that variant's seal's return. */
type Dispatched<E extends AnyEnum, VM> = {
  [N in keyof VariantsOf<E>]: Sealed<E, N, At<VM, N & string, "seal">>;
}[keyof VariantsOf<E>];

/** The enum's seal. The seal it receives selects the variant by the tag, and runs its seal. */
type EnumSealImpl<E extends AnyEnum, VM> = (
  value: Exclusive<E>,
  seal: (value: Exclusive<E>) => Dispatched<E, VM>,
) => unknown;

/**
 * Implements a trait one variant declares. See {@link EnumBuilder}'s `implTrait`, which this
 * mirrors for the variant.
 */
type VariantTrait<
  E extends AnyEnum,
  O extends Options,
  VM,
  M,
  N extends keyof VariantsOf<E> & string,
> = <Tr extends LoneTrait<Tr>, G, I extends Implement<Tr, G, VariantOf<E, N>>>(
  trait: Takes<
    VariantOf<E, N>,
    Tr,
    At<VM, N, "members", Record<never, never>> & At<VM, N, "assoc", Record<never, never>>,
    Complete<Tr, G>
  >,
  ...impl: Passes<Tr, G, I, VariantSupplied<E, O, VM, N>>
) => EnumBuilder<
  E,
  O,
  VM & { [K in `${N}:members`]: Unbound<MembersOf<Tr>, VariantOf<E, N>> },
  M,
  N
>;

/** What one variant's steps pass to a plugin. */
export type VariantState<
  E extends AnyEnum,
  O extends Options,
  VM,
  N extends keyof VariantsOf<E> & string,
  R = Sealed<E, N, At<VM, N, "seal">>,
> = StateOf<
  VariantOf<E, N>,
  Tagged<E, N>,
  R,
  InputOf<At<VM, N, "seal">, Tagged<E, N>>,
  SeedFor<E, N>,
  [payload: SeedFor<E, N>],
  At<VM, N, "create"> extends undefined
    ? Creates<[payload: SeedFor<E, N>], R>
    : CreatedBy<At<VM, N, "create">, VariantOf<E, N>, R, "val">,
  DraftFor<SeedFor<E, N>, Unpatched<O, N>>,
  never,
  never,
  "val"
>;

/** What `.implSeal`'s check says of the seal a plugin registered. `S` is as in {@link CheckedSeal}. */
export type PluginSeal<S extends (...args: never[]) => unknown, F> = [F] extends [
  (...args: infer A) => infer R,
]
  ? CheckedSeal<S, A, R>
  : unknown;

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
  [K in `${N}:members`]: [Extract<B["steps"], "members">] extends [never] ? unknown : B["members"];
} & {
  [K in `${N}:assoc`]: [Extract<B["steps"], "members">] extends [never] ? unknown : B["assoc"];
} & { [K in `${N}:raw`]: B["raw"] };

/**
 * One variant's steps on the builder, `.Circle.implSeal(…)`: the steps `Val.companion` takes, in
 * its order. Each returns the enum's builder, so the next variant follows with `.Square`. Write
 * each variant's steps together. Once another variant's step follows, this variant's steps are
 * removed from the chain.
 *
 * The gates come first, `implSeal` then `implCreate`. `impl`, `implTrait` and `implAssoc`
 * follow, and the first of them removes the gates from the chain.
 */
export type VariantSteps<
  E extends AnyEnum,
  O extends Options,
  VM,
  M,
  N extends keyof VariantsOf<E> & string,
  S = VariantTaken<VM, N>,
> = {
  readonly seal: CallBuildFirst;
  readonly create: CallBuildFirst;
  readonly patch: CallBuildFirst;
  /**
   * Collects the members taking this variant, which the function returns. Write it any number of times. A member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}.
   */
  impl: <G extends CompanionMembers<VariantOf<E, N>>>(
    fns: (
      // `NoInfer` for the type cost: see `Supplied` in `val.ts`.
      supplied: NoInfer<VariantSupplied<E, O, VM, N>>,
    ) => Unclaimed<E, G, VariantNames<VM, N> | Promised<VariantOf<E, N>>> &
      Arity<G> &
      ThisType<undefined>,
  ) => EnumBuilder<
    E,
    O,
    VM & { [K in `${N}:members`]: Own<G, CompanionMembers<VariantOf<E, N>>> },
    M,
    N
  >;
  implTrait: VariantTrait<E, O, VM, M, N>;
  /**
   * Collects this variant's members that do not take it first: `fromRadius`, a constant. Write it
   * any number of times. See `Val`'s `implAssoc`.
   */
  implAssoc: <G extends AssocMembers>(
    fns: (
      // `NoInfer` for the type cost: see `Supplied` in `val.ts`.
      supplied: NoInfer<VariantSupplied<E, O, VM, N>>,
    ) => Unclaimed<E, G, VariantNames<VM, N> | Promised<VariantOf<E, N>>> &
      LooseArity<G> &
      ThisType<undefined>,
  ) => EnumBuilder<E, O, VM & { [K in `${N}:assoc`]: Own<G, AssocMembers> }, M, N>;
  /** Applies a plugin to this variant. See `Val`'s `use`. */
  use: <B extends Additions>(
    plugin: Plugin<VariantState<E, O, VM, N>, B> &
      NoInfer<
        Pluggable<
          B,
          S,
          VariantNames<VM, N> | Wired | Promised<VariantOf<E, N>, B["traits"]>,
          TraitsOf<VariantOf<E, N>>,
          PluginSeal<VariantSealImpl<E, N>, B["seal"]>
        >
      >,
  ) => EnumBuilder<E, O, VM & VariantAdded<N, B>, M, N>;
} & ("members" extends S
  ? unknown
  : ("implSeal" extends S
      ? unknown
      : {
          /**
           * Replaces this variant's seal. It takes the payload with its tag, and the seal it
           * receives brands the payload and copies it. Its parameter may be wider than the payload,
           * so a schema library can validate it. It may not accept a string. Decode a wire format
           * before sealing.
           */
          implSeal: "implCreate" extends S
            ? (seal: "write `implSeal` before `implCreate`") => EnumBuilder<E, O, VM, M, N>
            : <
                A extends readonly unknown[] = [
                  value: Tagged<E, N>,
                  seal: (value: Tagged<E, N>) => VariantOf<E, N>,
                ],
                R = unknown,
              >(
                seal: ((...args: A) => R) & NoInfer<CheckedSeal<VariantSealImpl<E, N>, A, R>>,
              ) => EnumBuilder<E, O, VM & { [K in `${N}:seal`]: (...args: A) => R }, M, N>;
        }) &
      ("implCreate" extends S
        ? unknown
        : {
            /** Registers a function that creates this variant's payload, as `create`. */
            // Two signatures, for the reason given at `Val`'s `implCreate`.
            implCreate: {
              <G extends (...args: never[]) => SeedFor<E, N>>(
                create: CheckedCreate<SeedFor<E, N>, G>,
              ): EnumBuilder<E, O, VM & { [K in `${N}:create`]: G }, M, N>;
              <A extends readonly unknown[], R>(
                create: ((...args: A) => R) &
                  ((...args: A) => SeedFor<E, N>) &
                  CheckedReturn<SeedFor<E, N>, R>,
              ): EnumBuilder<E, O, VM & { [K in `${N}:create`]: (...args: A) => unknown }, M, N>;
            } & {
              /**
               * A `create` that bypasses the seal and returns the variant. See `Val`'s
               * `implCreate.noseal`.
               */
              noseal: <G extends AnyFn>(
                create: Argumentless<SeedFor<E, N>, G>,
              ) => EnumBuilder<E, O, VM & { [K in `${N}:create`]: Unsealed }, M, N>;
            };
          }));

/**
 * What `implTrait` on the union accepts for `Tr`. A trait one variant declares is that variant's
 * to implement.
 */
type UnionTakes<E extends AnyEnum, Tr extends AnyTrait, M, Ok> =
  string extends NamesOf<Tr>
    ? Takes<E, Tr, M, Ok>
    : [NamesOf<Tr>] extends [TraitNames<DeclaredTraits<E>>]
      ? Takes<E, Tr, M, Ok>
      : [NamesOf<Tr>] extends [TraitsOf<E>]
        ? "a variant declares this trait, so it implements the trait itself"
        : Takes<E, Tr, M, Ok>;

/**
 * What `Enum.companion` returns, which its steps add to and `.build()` closes.
 *
 * Inferred, not written: it is exported so your own declarations can name it.
 *
 * `.tag` comes first if the enum has a custom tag key. Each variant's steps come next, under its
 * name, written together. Once another variant's step follows, the steps of the variant before it
 * are removed from the chain. Then the enum's, in `Val`'s order: `implSeal` then `implCreate`, and
 * `impl`, `implTrait` and `implAssoc` after them. The first of the enum's steps removes the
 * variants' steps from the chain.
 */
// The variants come before the enum because the enum's seal passes the payload to theirs, so its
// type is known once theirs are.
export type EnumBuilder<
  E extends AnyEnum,
  O extends Options = [],
  VM = Record<never, never>,
  M = Record<never, never>,
  // The variant named by the last variant step. A variant other than `L` that has steps is removed
  // from the builder.
  L = never,
  F = undefined,
  C = undefined,
  D extends EnumTaken = never,
  A = Record<never, never>,
> = {
  readonly seal: CallBuildFirst;
  readonly match: CallBuildFirst;
  /**
   * Closes the chain and returns the companion. The builder holds the steps alone: the variants'
   * frames, `seal`, `match` and the members are the companion's.
   */
  build: Build<EnumMissing<E, O, VM, M, A>, EnumCompanion<E, O, VM, M, F, C, A>>;
} & ([D] extends [never]
  ? {
      readonly [
        N in keyof VariantsOf<E> as [N] extends [L]
          ? N
          : [Extract<keyof VM, `${N & string}:${string}`>] extends [never]
            ? N
            : never
      ]: VariantSteps<E, O, VM, M, N & string>;
    }
  : unknown) &
  ("members" extends D
    ? unknown
    : ("implSeal" extends D
        ? unknown
        : {
            /**
             * Registers the seal that the enum's `seal` runs before the tag selects a variant, so
             * it can also reject a tag that selects no variant. The seal it receives selects the
             * variant and runs that variant's seal. A variant's own `seal`, `create` and `patch` do
             * not pass through it.
             *
             * This is the place to check a payload that has not been validated, such as an object
             * from `JSON.parse`. Its parameter may be wider than the payload, so a schema library
             * can validate it, but may not accept a string.
             */
            implSeal: "implCreate" extends D
              ? (
                  seal: "write `implSeal` before `implCreate`",
                ) => EnumBuilder<E, O, VM, M, L, F, C, D>
              : <
                  A extends readonly unknown[] = [
                    value: Exclusive<E>,
                    seal: (value: Exclusive<E>) => Dispatched<E, VM>,
                  ],
                  R = unknown,
                >(
                  seal: ((...args: A) => R) & NoInfer<CheckedSeal<EnumSealImpl<E, VM>, A, R>>,
                ) => EnumBuilder<E, O, VM, M, L, (...args: A) => R, C, D | "implSeal">;
          }) &
        ("implCreate" extends D
          ? unknown
          : {
              /**
               * Registers a function that creates a tagged payload, as `create`. Any arguments, a
               * payload of one variant out, which `seal` then receives.
               */
              implCreate: {
                <G extends (...args: never[]) => Exclusive<E>>(
                  create: CheckedCreate<Exclusive<E>, G>,
                ): EnumBuilder<E, O, VM, M, L, F, G, D | "implCreate">;
                <A extends readonly unknown[], R>(
                  create: ((...args: A) => R) &
                    ((...args: A) => Exclusive<E>) &
                    CheckedReturn<Exclusive<E>, R>,
                ): EnumBuilder<E, O, VM, M, L, F, (...args: A) => unknown, D | "implCreate">;
              } & {
                /**
                 * A `create` that bypasses every seal and returns the variant its payload's tag
                 * names, for a payload the seals always accept. Takes no arguments. Development
                 * still runs the seals, and throws if one rejects the payload or changes it.
                 */
                noseal: <G extends AnyFn>(
                  create: Argumentless<Exclusive<E>, G>,
                ) => EnumBuilder<
                  E,
                  O,
                  VM,
                  M,
                  L,
                  F,
                  Unsealed & { payload: ReturnType<G> },
                  D | "implCreate"
                >;
              };
            })) & {
    /**
     * Collects the members taking the union, which the function returns. Write it any number
     * of times.
     *
     * The function receives `seal`, `create` where `.implCreate` registered one, and the
     * members that the enum's earlier steps registered. A member reaching the companion for
     * anything else (`match`, a variant or a member of the same call) references it and
     * annotates its return type.
     *
     * `match`, `[Tag].match` and a member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}.
     */
    impl: <G extends UnionMembers<E>>(
      fns: (
        // `NoInfer` for the type cost: see `Supplied` in `val.ts`.
        supplied: NoInfer<EnumSupplied<E, VM, M, F, C, A>>,
      ) => Unclaimed<E, G, keyof M | keyof A> & Arity<G> & ThisType<undefined>,
    ) => EnumBuilder<E, O, VM, M & Own<G, CompanionMembers<E>>, L, F, C, D | "members", A>;
    /**
     * Collects the members that do not take the union first: `parse`, `fromArgs`, a constant.
     * Write it any number of times. See `Val`'s `implAssoc`.
     *
     * A member building a variant calls the variant's constructor through the companion, and
     * annotates its return type: `parse: (raw: string): Shape => Shape.Circle.create(…)`.
     */
    implAssoc: <G extends UnionAssoc<E>>(
      fns: (
        // `NoInfer` for the type cost: see `Supplied` in `val.ts`.
        supplied: NoInfer<EnumSupplied<E, VM, M, F, C, A>>,
      ) => Unclaimed<E, G, keyof M | keyof A> & LooseArity<G> & ThisType<undefined>,
    ) => EnumBuilder<E, O, VM, M, L, F, C, D | "members", A & Own<G, AssocMembers>>;
    /** Applies a plugin to the enum. See `Val`'s `use`. */
    use: <B extends Additions>(
      plugin: Plugin<EnumState<E, VM, F, C>, B> &
        NoInfer<
          Pluggable<
            B,
            D,
            | keyof M
            | keyof A
            | Wired
            | "match"
            | keyof VariantsOf<E>
            | Unimplemented<DeclaredTraits<E>, B["traits"]>,
            TraitNames<DeclaredTraits<E>>,
            PluginSeal<EnumSealImpl<E, VM>, B["seal"]>
          >
        >,
    ) => EnumBuilder<
      E,
      O,
      VM,
      M & B["members"],
      L,
      Or<B["seal"], F>,
      Or<B["creator"], C>,
      D | Extract<B["steps"], EnumTaken>,
      A & B["assoc"]
    >;
    /**
     * Implements a trait the enum declares. The implementation takes the union, so a member that
     * differs per variant is a `match` inside it.
     */
    implTrait: <Tr extends LoneTrait<Tr>, G, I extends Implement<Tr, G, E>>(
      trait: UnionTakes<E, Tr, M & A, Complete<Tr, G>>,
      ...impl: Passes<Tr, G, I, EnumSupplied<E, VM, M, F, C, A>>
    ) => EnumBuilder<E, O, VM, M & Unbound<MembersOf<Tr>, E>, L, F, C, D | "members", A>;
  };

/** What the enum's own part of the builder passes to a plugin. */
export type EnumState<
  E extends AnyEnum,
  VM,
  F,
  C,
  R = [F] extends [undefined] ? Dispatched<E, VM> : Returned<F>,
> = StateOf<
  E,
  Exclusive<E>,
  R,
  InputOf<F, Exclusive<E>>,
  Exclusive<E>,
  never,
  CreatedBy<C, E, R, "enum">,
  undefined,
  never,
  never,
  "enum"
>;

/** Where the chain starts: a tag of its own is named first, since the builder writes it. */
type Start<E extends AnyEnum, O extends Options> = [TagOf<E>] extends ["_tag"]
  ? EnumBuilder<E, O>
  : {
      /** Names the tag field, which the companion writes at run time. */
      tag: (key: TagOf<E>) => EnumBuilder<E, O>;
    };

type Payload = Record<string, unknown>;

/** What the enum's steps, or one variant's, registered. */
type Registered = Steps<Payload>;

type Variants = Record<string, Registered>;

type Handler = (value?: unknown) => unknown;

type HandlerMap = Record<PropertyKey, Handler>;

/**
 * The handler for `tag`. `[Otherwise]` is read before `_`, because where a variant is named `_`,
 * `_` is that variant's handler and `[Otherwise]` handles the rest.
 */
const arm = (handlers: HandlerMap, tag: string): Handler =>
  (handlers[tag] ?? handlers[Otherwise] ?? handlers["_"])!;

const matchTag = dual((tag: string, handlers: HandlerMap) => arm(handlers, tag)());

/**
 * Reads `key` off `own` or resolves a string through `rest`, which returns the frame of the
 * variant by that name. A symbol `own` lacks reaches here from `await`, `JSON.stringify` and every
 * other protocol read, and would otherwise resolve to a variant, since nothing at run time lists
 * the names. `then` resolves to a frame, which is not a function, so the object is not a thenable.
 *
 * Each function in `own` reads its properties from the frame of the variant with the same name
 * first, so `.impl(…)` is the step and `.impl.implSeal(…)` the variant's. The frame's properties
 * hide the function's own, `name` and `length` included. No variant shares a name with one of
 * `members`.
 */
const resolving = (
  own: Record<string, unknown>,
  rest: (key: string) => unknown,
  members?: object,
): object => {
  for (const key in own)
    own[key] = new Proxy(own[key] as object, {
      get: (target, property) => {
        const frame = rest(key) as object;
        return (Object.hasOwn(frame, property) ? frame : target)[property as never];
      },
    });
  return new Proxy(
    { ...members, ...own },
    {
      get: (target, key) =>
        Object.hasOwn(target, key)
          ? (target as Record<PropertyKey, unknown>)[key]
          : typeof key === "string"
            ? rest(key)
            : undefined,
    },
  );
};

/**
 * One builder state: what the steps registered so far. The order of the steps is the type's to
 * enforce. A name that is not a step is a variant's, whose steps register under it.
 */
const builder = (tag: string, variants: Variants, own: Registered): object =>
  resolving(
    {
      tag: (key: string) => builder(key, variants, own),
      ...steps(own, (change) => builder(tag, variants, { ...own, ...change })),
      build: () => assemble(tag, variants, own),
    },
    (name) =>
      steps(variants[name], (change) =>
        builder(tag, { ...variants, [name]: { ...variants[name], ...change } }, own),
      ),
  );

/**
 * What development's check of the enum's `implCreate.noseal` hands the next variant's seal: it
 * hears what that seal passed to the default one.
 */
let watching: ((candidate: Payload, sealed: unknown) => void) | undefined;

/**
 * One variant's frame: a Val companion whose `create` mints the tag. `seal` takes the tag with the
 * payload and checks it like any other field, so nothing rewrites it.
 */
const frame = (tag: string, name: string, registered: Registered): object => {
  const mint = (payload: Payload): Payload => {
    // Before the spread, which would turn a string into a character map.
    assertVariantPayload(payload);
    return { ...payload, [tag]: name };
  };
  const { seal, create } = registered;
  return attach({
    ...registered,
    seal: (value, terminal) => {
      // Taken here, so a value this seal builds on the way runs with nothing watching it.
      let watcher: typeof watching;
      if (development) [watcher, watching] = [watching, undefined];
      assertVariantPayload(value);
      const end = (checked: unknown) => {
        const sealed = terminal(checked);
        watcher?.(checked as Payload, sealed);
        return sealed;
      };
      return seal ? seal(value as Payload, end) : end(value);
    },
    // The tag is minted as the payload comes out, the way `create` generates what it generates.
    create: create ? (...args: never[]) => mint(create(...args) as Payload) : mint,
  });
};

/**
 * The companion. It is a proxy: it does not know the variant names, so anything it does not
 * handle itself becomes a frame. A variant the steps named is built here, so a member it rejects
 * throws where the chain is.
 */
const assemble = (tag: string, variants: Variants, own: Registered): object => {
  const { seal, create, noseal } = own;
  // Remembered for the allocation, not for identity: a frame built twice behaves the same, and
  // rebuilding one on every read would make a fresh closure per member per access.
  const frames = new Map<string, unknown>();
  const at = (name: string): unknown => {
    let found = frames.get(name);
    if (found === undefined) frames.set(name, (found = frame(tag, name, variants[name] ?? {})));
    return found;
  };
  for (const name of Object.keys(variants)) at(name);
  const dispatch = (value: Payload) =>
    (at(value[tag] as string) as { seal: (value: Payload) => unknown }).seal(value);
  const sealing = seal ? (value: Payload) => seal(value, dispatch) : dispatch;
  // Development runs every seal anyway, and throws unless the variant's seal hands the default
  // one a payload equal to the created one.
  const unsealed = (payload: Payload): unknown => {
    if (!development) return of(payload as never);
    const heard: unknown[] = [];
    const watch = (value: Payload) => {
      watching = (candidate, sealed) =>
        heard.push(equals(payload as never, candidate as never) ? sealed : notFixedPoint());
      return dispatch(value);
    };
    try {
      if (seal) seal(payload, watch);
      else watch(payload);
    } finally {
      watching = undefined;
    }
    return heard.length ? heard[0] : notFixedPoint();
  };

  const gates: Record<PropertyKey, unknown> = {
    match: dual((value: Payload, handlers: HandlerMap) =>
      arm(handlers, value[tag] as string)(value),
    ),
    seal: sealing,
    ...(create && {
      create: noseal
        ? () => unsealed(create() as Payload)
        : (...args: never[]) => sealing(create(...args) as Payload),
    }),
    [Tag]: { match: matchTag, key: tag },
  };
  // A copy, so that `resolving` wraps the gates alone.
  const members = { ...gates };
  register(own as Steps, gates, members);
  return resolving(gates, at, members);
};

// The key is the error message. For a union of enums, the checker reports the key as missing.
// The key is the error message. Without it, a Val reports the enum's private phantom as missing.
type NotVal<E> = {
  // Any enum's phantom, whatever its name: a broken enum fails `AnyEnum` and reports its own fault.
  readonly [
    M in "a Val is built by `Val.companion`" as [E] extends [
      EnumPhantom<unknown, unknown, unknown, unknown, unknown, unknown>,
    ]
      ? never
      : [E] extends [AnyVal]
        ? M
        : never
  ]: never;
};

// A variant carries the whole enum in its phantom, so its tag is compared with the variants' names.
type OneEnum<E> = {
  readonly [
    M in 0 as IsUnion<Declared<E>["name"]> extends true
      ? "a companion builds one enum"
      : [E] extends [AnyEnum]
        ? [keyof VariantsOf<E>] extends [E[TagOf<E> & keyof E]]
          ? never
          : "a companion builds the whole enum, not some of its variants"
        : never
  ]: never;
};

/**
 * Bundles an enum's `seal`, its variants and its members. `.build()` closes the chain.
 *
 * A list may follow `E`: {@link Private}, `Unpatchable`, and {@link VariantOptions} for one
 * variant, as in `Enum.companion<Order, [Private<"seal">, Unpatchable<"id">]>()`.
 */
export const companion = <
  E extends NotVal<E> & AnyEnum & OneEnum<E>,
  const O extends readonly EnumOption<E>[] & OneList<O> & LoneVariants<O> = [],
>(): Listed<O | Lists<O>, Start<E, O>> =>
  builder("_tag", {}, {}) as Listed<O | Lists<O>, Start<E, O>>;

/** Nothing, or the reason a {@link VariantOptions} joined with another option by `&` is rejected. */
type LoneVariants<O> = true extends { [I in keyof O]: IsJoinedVariant<O[I]> }[keyof O & number]
  ? Invalid<"`VariantOptions` cannot be intersected with another option; list each one">
  : unknown;

// The options read back from an intersection do not rebuild it. `OneList` reports `never`, and a
// second message would hide its own.
type IsJoinedVariant<X> = [X] extends [never]
  ? false
  : [X] extends [VariantOptionsPhantom<infer N, infer L>]
    ? [VariantOptionsPhantom<N, L>] extends [X]
      ? false
      : true
    : false;

/** The variants' own option lists, which `any` satisfies as it does the enum's. */
type Lists<O> = O extends readonly unknown[]
  ? O[number] extends infer X
    ? X extends VariantOptionsPhantom<string, infer L>
      ? L
      : never
    : never
  : never;
