import { createMembers, dual } from "./dual/index.ts";
import type { Arity, Dual, LooseArity } from "./dual/index.ts";
// Type-only, so nothing from enum.ts crosses at run time. The phantom stays in enum.ts, beside
// the declaration that carries it.
import type { AnyEnum } from "./enum.ts";
import { development } from "./env.ts";
import { Shared, Traits } from "./keys.ts";
import type {
  PhantomBrand,
  PhantomPayload,
  PhantomTypes,
  RecKey,
  RecordKey,
  Unbuilt,
  VerdictKey,
} from "./keys.ts";
import * as Val from "./namespace/val.ts";
import type { Additions, CreatedBy, Or, Pluggable, Plugin, StateOf } from "./plugin.ts";
import type {
  AnyTrait,
  Implement,
  MembersOf,
  LoneTrait,
  TraitBrand,
  TraitHost,
  DynStep,
  Build,
  MissingOf,
  Promised,
  TraitsOf,
  Unbound,
} from "./trait.ts";
import type { NoArguments, CheckedCreate, CheckedReturn, Unsealed } from "./types/shared/create.ts";
import type { DeepReadonly, Gathered } from "./types/shared/deep-readonly.ts";
import type { Invalid } from "./types/shared/invalid.ts";
import type {
  CompanionOption,
  HiddenBy,
  NoOption,
  Options,
  PatchableKeys,
  Shown,
  Unhideable,
  UnpatchableKeys,
  Unregistered,
} from "./types/shared/options.ts";
import type { Draft, Patch, PatchFn, Without } from "./types/shared/patch.ts";
import type { CheckedRecord } from "./types/shared/record.ts";
import type { CheckedSeal } from "./types/shared/seal.ts";
import type {
  Complete,
  First,
  Grown,
  Own,
  Passes,
  Prior,
  Taken,
  Takes,
} from "./types/shared/steps.ts";
import type { IsOneLiteral, IsUnion, OneLiteral } from "./types/shared/union.ts";
import type { Allowed, Validate } from "./types/shared/validate.ts";
import type { DeclarableTraits, Grounded, Holding, Verdicted } from "./types/shared/verdict.ts";
import type { Opened } from "./types/val/opened.ts";
import type { RecArgument } from "./types/val/rec-argument.ts";

// Re-exported, because the declarations a user emits reference these through `valof/internal/val`.
export type { Code, Invalid, Refused } from "./types/shared/invalid.ts";
export type {
  IsOneLiteral,
  IsUnion,
  OneLiteral,
  UnionToIntersection,
} from "./types/shared/union.ts";
export type { Homomorphic, Same } from "./types/shared/same.ts";
export type { IsRec } from "./types/shared/kind.ts";
export type { CheckedRecord, ListedKeys, RecordKey, RecordValue } from "./types/shared/record.ts";
export type {
  Allowed,
  AnyField,
  AnyKeys,
  Checked,
  MisplacedTag,
  Validate,
} from "./types/shared/validate.ts";
export type { Tagged } from "./types/shared/tagged.ts";
export type { DeepReadonly, EmptyField, NotVal } from "./types/shared/deep-readonly.ts";
export type { Fits } from "./types/shared/verdict.ts";
export type { Draft, Drafts, Patch, PatchFn, Sync, Without } from "./types/shared/patch.ts";
export type { OfPayload, Synchronous } from "./types/shared/seal.ts";
export type { NoArguments, CheckedCreate, CheckedReturn, Unsealed } from "./types/shared/create.ts";
export type {
  HiddenBy,
  NoOption,
  Options,
  Private,
  Shown,
  Unpatchable,
  UnpatchableKeys,
  UnpatchablePhantom,
  Unregistered,
} from "./types/shared/options.ts";
export type {
  Complete,
  First,
  Grown,
  HeldBy,
  Own,
  Passes,
  Prior,
  Takes,
} from "./types/shared/steps.ts";

/** Primitives allowed as values. `undefined` is deliberately excluded. */
export type Primitive = string | number | boolean | bigint | null;

/** Type-only nominal identity. Private members disappear from `keyof` and object spreads. */
// Exported, as `Nocopy` is, for the `.d.ts` of a Val inferred without its alias.
export declare class Phantom<K extends string, T> {
  private readonly [PhantomBrand]: K;
  private readonly [PhantomPayload]: T;
  /** Declaration emit erases private field types; protected keeps the type arguments recoverable. */
  protected readonly [PhantomTypes]: readonly [K, T];
}

/**
 * The payload's verdict, read at every gate through {@link AnyVal}. A private field is not read
 * while a type alias resolves, which is what lets a Val reference itself: see {@link Rec}.
 */
export declare class Verdict<X> {
  private readonly [VerdictKey]: X;
}

export type AnyVal = Phantom<string, unknown> & Verdict<true>;

/**
 * A deferred reference to a Val, so a type can reference itself. It is erased from the value and
 * from the payload a constructor takes, so it appears in the declaration alone.
 *
 * ```ts
 * type Tree = Val<"app/Tree", { value: number; children: Rec<Tree>[] }>;
 * const Tree = Val.companion<Tree>().build();
 *
 * const leaf = Tree.seal({ value: 1, children: [] });
 * const root = Tree.seal({ value: 2, children: [leaf] });
 * root.children[0]; // Tree
 * ```
 *
 * Write it in a field, around the type being declared and nothing else. `Rec<number>` and
 * `Rec<Other>` are not type errors, and erase to `number` and `Other`.
 */
export interface Rec<V extends RecArgument<V>> {
  readonly [RecKey]: V;
}

/** The payload of a {@link ValRecord}: a value `V` under each key `K`. */
export interface RecordOf<K extends string, V> {
  readonly [RecordKey]: readonly [K, V];
}

export type Collection = RecordOf<string, unknown>;

/**
 * A Val holding a value under each key, as a plain object. Declare it with a record type:
 * `type Prices = Val.Record<"Prices", { [name: string]: Money }>`, then
 * `Val.Record.companion<Prices>()`. A `Record<string, Money>` fits too. An interface and the type
 * inferred from a schema fit where they have an index signature. A set holds `true`:
 * `Val.Record<"Tags", { [tag: string]: true }>`. Build one with the companion's `fromEntries`, which
 * takes an iterable of `[key, value]` entries, so each value is checked against the declared value
 * type. Read an entry as `prices[key]`, and change one with the companion's `set` and `delete`.
 *
 * A key cannot be a literal. Where the keys are known in advance, declare a Val with a field for each:
 * `Val<"Point", { x: number; y: number }>`.
 *
 * The companion has no `seal`: an object typed with fewer keys could hide entries. A seal
 * registered with `.implSeal` receives the object the entries fold into.
 *
 * A record holding itself goes through a Val: `type Node = Val<"Node", { kids: Kids }>` and
 * `type Kids = Val.Record<"Kids", { [name: string]: Rec<Node> }>`.
 *
 * The third type argument declares traits, as a {@link Val}'s does. A trait with fields is a type
 * error. Hold the record in a field of a Val that declares the trait.
 */
// Not an `UncheckedVal`, whose payload depends on the traits. TypeScript would leave that payload
// unresolved, and a record would be circular where it holds a Val that references it with `Rec`.
export type ValRecord<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends CheckedRecord<R>,
  Tr extends AnyTrait & DeclarableTraits<Tr, Collection> = never,
> = DeepReadonly<RecordOf<keyof R & string, R[keyof R]>> &
  Phantom<B, RecordOf<keyof R & string, R[keyof R]>> &
  Verdict<
    IsOneLiteral<B> extends false
      ? Invalid<"a Val's brand must be one string literal">
      : Verdicted<RecordOf<keyof R & string, R[keyof R]>, Tr>
  > &
  TraitBrand<Tr>;

/**
 * A branded value type. A declared trait adds the fields it requires to the payload.
 *
 * A payload that breaks the allowed-type rules, or contradicts a declared trait, is a type error
 * reported at the type argument.
 *
 * The rules cannot check a type parameter, so `Val<"Page", { items: T[] }>` and `Val<K, string>`
 * inside a generic type are type errors. Share the fields with {@link Payload} instead.
 */
// Every broken rule is recorded in the verdict, which stops the Val satisfying `AnyVal`. See
// `Verdicted`.
type Val<
  K extends OneLiteral<K, "a Val's brand must be one string literal">,
  T extends Allowed<T, "Val">,
  Tr extends AnyTrait & DeclarableTraits<Tr, T> = never,
> = UncheckedVal<K, T, Tr>;

/**
 * {@link Val} with no constraint on the payload, for a Val the library builds from a generic
 * declaration: an Enum's variant. Its verdict still records every broken rule.
 */
export type UncheckedVal<K extends string, T, Tr extends AnyTrait = never> = DeepReadonly<
  Grounded<Holding<T, Tr>>
> &
  Phantom<K, Holding<T, Tr>> &
  Verdict<
    IsOneLiteral<K> extends false
      ? Invalid<"a Val's brand must be one string literal">
      : Verdicted<T, Tr>
  > &
  TraitBrand<Tr>;

export { Val };

/** The Val's brand string. */
export type BrandOf<V extends AnyVal> = V extends Phantom<infer K, unknown> ? K : never;

/** The payload as the declaration wrote it, {@link Rec} markers included. */
export type Declared<V> = V extends Phantom<string, infer T> ? T : never;

/**
 * The Val's payload type, with the brand removed at every depth: a nested Val, and the one a
 * {@link Rec} references, is its payload too.
 *
 * A Val whose payload declares a mutable array or a `Val.Record` does not fit its `PayloadOf`.
 * Return the copy that `Val.unwrap` makes.
 */
export type PayloadOf<V extends AnyVal> = Opened<Declared<V>>;

/**
 * Marks a type as meant for a payload: `type Fields = Payload<{ id: string }>`. An allowed payload
 * is `T` unchanged. One that breaks the allowed-type rules is reported at the type argument. A Val
 * declared with a rejected `Payload` is rejected like one declared with `T`.
 *
 * The rules cannot check a type parameter, so `Payload<{ left: T }>` inside a generic type is a type error.
 *
 * valof-lint's `no-data-type-outside-valof` allows a type marked this way inside a Valof type, in the
 * first type argument of `CompanionPlugin.create`, and in the function passed to `implSeal` or
 * `implCreate`. It reports any other exported data type.
 *
 * Not {@link PayloadOf}, which extracts the payload from a Val.
 */
export type Payload<T extends Allowed<T, "Payload">> = Validate<T, true, "Payload">;

/**
 * The payload as constructors, `Val.of` and a custom seal accept it.
 *
 * Deep-readonly, so that a constructor also accepts a payload taken from an existing value. A
 * constructor takes a mutable payload too, and every one except `nocopy` deep-copies it. In a custom
 * seal, it prevents the seal from changing the payload.
 */
export type SeedOf<V extends AnyVal> = DeepReadonly<Declared<V>, true>;

/**
 * The default seal without the copy. Like a cast, it is the caller's word that nothing else holds
 * the payload, so it takes a mutable one too: a value from a library need not be cast to readonly
 * first.
 */
// Exported, as `Sync` and `Drafts` are, so a user's `.d.ts` references it through `valof/internal/val`.
export type Nocopy<V extends AnyVal, R = V> = (value: SeedOf<V>) => R;

export type AnyFn = (...args: never[]) => unknown;

/** What a companion may hold besides members: constants, lookup tables, and so on. */
export type NonFn = Primitive | undefined | readonly unknown[] | Record<string, unknown>;

/**
 * Names the library reserves on a companion. A function taking one would shadow it, so both
 * entry points reject them: `.impl` through {@link CompanionMembers}, a trait member through
 * `Declarable`.
 */
// Everything here has a step of its own. A `seal` whose first parameter accepts the Val, common for
// primitive payloads, would otherwise satisfy the index signature and attach as an ordinary
// function, leaving `patch` unrouted. The library defines `patch`, and you cannot replace it: a
// derivation with different rules deserves its own name, and can seal inside it. Use `.implSeal` /
// `.implCreate`.
export type Wired = "seal" | "create" | Unhidden;

/** The names among {@link Wired} that `Private` cannot hide. */
export type Unhidden = "patch" | "dyn";

/** The names every `.impl` rejects. */
type Rejected = Partial<Record<Wired, never>>;

/** The keys of {@link Rejected}, which valof-lint reads. */
export type Reserved = keyof Rejected;

/**
 * The members a companion accepts, each taking its Val first.
 *
 * `V` is unconstrained so an enum's variant, which is a Val behind a second phantom, can name it.
 */
export type CompanionMembers<V> = Rejected &
  // A record's own members.
  RecordMembers<V> & {
    /**
     * One callable member only. This is the contextual type for the Val parameter, and TypeScript
     * takes one from a union only while a single constituent has a call signature. `NonFn` has
     * none. A second function type would, and the parameter then falls back to implicit `any`
     * with no error.
     */
    // oxlint-disable-next-line no-explicit-any -- `never[]` would type unannotated extra parameters as `never`
    [key: string]: ((value: V, ...rest: any[]) => unknown) | NonFn;
  };

/** The names a {@link ValRecord}'s companion carries, which its steps may not register. */
export type RecordNames<V> = Declared<V> extends Collection ? CollectionNames : never;

export type CollectionNames =
  | "set"
  | "delete"
  | "has"
  | "keys"
  | "values"
  | "entries"
  | "fromEntries";

/** The members `.implAssoc` accepts: functions with names the library does not reserve. */
export type AssocMembers = Rejected & Record<string, unknown>;

/** The names a record's companion takes for its own members. */
export type RecordMembers<V> = Partial<Record<RecordNames<V>, never>>;

/**
 * What the seal produces, propagated verbatim. The library never inspects it, so `Result` and
 * friends need no support here.
 */
type Constructed<V extends AnyVal, F> = F extends (...args: never[]) => infer R ? R : V;

/**
 * What `create` returns: the payload, or the entries of a {@link ValRecord}, since a plain object
 * could hide entries.
 */
type SourceOf<V extends AnyVal> = [Declared<V>] extends [Collection]
  ? Gathered<Declared<V>>
  : SeedOf<V>;

/** The public face of `create`: its own arguments, and whatever the seal returns. */
type Creating<V extends AnyVal, N, F> = [N] extends [Unsealed]
  ? () => V
  : N extends (...args: infer A) => unknown
    ? (...args: A) => Constructed<V, F>
    : undefined;

type CreateMethod<V extends AnyVal, N, F> = [Creating<V, N, F>] extends [undefined]
  ? Record<never, never>
  : {
      /**
       * Creates a payload and seals it, so it returns whatever the seal returns. With
       * `.implCreate.noseal`, returns the Val.
       */
      create: Creating<V, N, F> & {
        /** The same, without copying the payload. */
        nocopy: Creating<V, N, F>;
      };
    };

type SealMethod<V extends AnyVal, F> = {
  /**
   * The single gate a payload passes to become a value. `create` and `patch` go through it, except
   * that a `create` registered with `.implCreate.noseal` skips it in production. Without
   * `.implSeal`, it brands the payload and copies it.
   */
  seal: ((value: SeedOf<V>) => Constructed<V, F>) & {
    /**
     * Runs `seal` without copying the payload. The caller must ensure that nothing else
     * changes it.
     */
    nocopy: Nocopy<V, Constructed<V, F>>;
  };
};

// `"create"` where `implCreate` registered one. A Val has no default `create`, as a variant has.
type Created<N> = [N] extends [undefined] ? never : "create";

/**
 * `patch` exists only when there is something to patch: `Patch` is `never` for primitives and
 * arrays, so for those the function is left out of the type. Write a named derivation of your
 * own instead, and seal inside it.
 */
type PatchMethod<V extends AnyVal, F, O extends Options> = [Patch<SeedOf<V>>] extends [never]
  ? Record<never, never>
  : {
      /**
       * Runs a recipe on a draft and seals the result, so it returns whatever the seal returns:
       * `patch` cannot bypass a smart constructor. Where the recipe changed nothing, it keeps the
       * original value without copying (still passing it through a custom seal). The recipe assigns
       * to a {@link Draft} of the payload.
       */
      patch: PatchFn<V, Constructed<V, F>, SeedOf<V>, UnpatchableKeys<O[number]> & keyof SeedOf<V>>;
    };

/**
 * A type's members, its `seal`, and the `create` and `patch` that go through it. Not callable: a
 * call reads as a construction that cannot fail, and a seal can.
 *
 * Inferred, not written: it is exported so your own declarations can name it.
 */
export type Companion<
  V extends AnyVal,
  M extends CompanionMembers<V>,
  N = undefined,
  F = undefined,
  O extends Options = [],
  A = Record<never, never>,
> = Prior<V, Omit<M, Wired | HiddenBy<O[number]>>, Shown<A, HiddenBy<O[number]>>> &
  ("create" extends HiddenBy<O[number]> ? unknown : CreateMethod<V, N, F>) &
  // A record's companion has no `seal`: a caller could pass an object typed with fewer keys.
  ([Declared<V>] extends [Collection]
    ? CollectionMethods<V, F>
    : ("seal" extends HiddenBy<O[number]> ? unknown : SealMethod<V, F>) & PatchMethod<V, F, O>) &
  TraitHost &
  ([Promised<V>] extends [never] ? unknown : { readonly dyn: DynStep<V> });

/** Builds a {@link ValRecord} from entries. */
type FromEntriesMethod<V extends AnyVal, F> = {
  /**
   * Folds the entries into an object and seals it, so it returns whatever the seal returns. A
   * later entry replaces an earlier one with the same key.
   */
  fromEntries: (entries: Gathered<Declared<V>>) => Constructed<V, F>;
};

/** The members a {@link ValRecord} companion carries. Each that builds a record goes through the seal. */
type CollectionMethods<V extends AnyVal, F> =
  Declared<V> extends RecordOf<infer K, infer E>
    ? FromEntriesMethod<V, F> & {
        /**
         * Sets the value under a key and seals the result, so it returns whatever the seal returns.
         * Keeps the original record without copying where it already holds that value.
         */
        set: Dual<(record: V, key: K, value: DeepReadonly<E, "field">) => Constructed<V, F>, V>;
        /**
         * Removes a key and seals the result, so it returns whatever the seal returns. Keeps the
         * original record without copying where it lacks the key.
         */
        delete: Dual<(record: V, key: K) => Constructed<V, F>, V>;
        /**
         * Whether the record holds a key. To check a string from outside, call
         * `Object.hasOwn(record, key)`. `key in record` is also true for a key the record inherits,
         * such as `toString`.
         */
        has: Dual<(record: V, key: K) => boolean, V>;
        /** The keys, typed `K`, in the order `Object.keys` gives. */
        keys: (record: V) => readonly K[];
        /** The values, in the order `Object.values` gives. */
        values: (record: V) => readonly DeepReadonly<E>[];
        /** The entries, typed `[K, V]`, in the order `Object.entries` gives. */
        entries: (record: V) => readonly (readonly [K, DeepReadonly<E>])[];
      }
    : Record<never, never>;

/**
 * What a step's function receives, as `impl` on {@link ValBuilder} lists. `Private` removes
 * nothing here.
 */
// Each step wraps it in `NoInfer` where it uses it. It holds no type parameter to infer, but
// unwrapped, inference walks all of it anyway and more than doubles the instantiations (notes
// §15.4). Wrapped inside this alias, the parameter's hover shows the expanded type instead of
// `Supplied<…>`.
type Supplied<V extends AnyVal, N, F, O extends Options, T, A> = Prior<V, T, A> &
  CreateMethod<V, N, F> &
  ([Declared<V>] extends [Collection]
    ? CollectionMethods<V, F>
    : SealMethod<V, F> & PatchMethod<V, F, O>);

/** The draft a companion's state holds, or `undefined` where there is nothing to patch. */
export type DraftFor<T, X> = [Patch<T>] extends [never] ? undefined : Without<Draft<T>, X>;

/** What a companion's builder passes to a plugin. */
export type PluginState<V extends AnyVal, N, F, O extends Options> =
  Declared<V> extends RecordOf<infer K, infer E>
    ? StateOf<
        V,
        SeedOf<V>,
        Constructed<V, F>,
        SourceOf<V>,
        never,
        CreatedBy<N, V, Constructed<V, F>, "record">,
        undefined,
        K,
        DeepReadonly<E, "field">,
        "record"
      >
    : StateOf<
        V,
        SeedOf<V>,
        Constructed<V, F>,
        SeedOf<V>,
        never,
        CreatedBy<N, V, Constructed<V, F>, "val">,
        DraftFor<SeedOf<V>, UnpatchableKeys<O[number]>>,
        never,
        never,
        "val"
      >;

/** What `.implSeal`'s check says of the seal a plugin registered. */
export type PluginSeal<V extends AnyVal, F> = [F] extends [(...args: infer A) => infer R]
  ? CheckedSeal<V, A, R>
  : unknown;

/**
 * What a builder holds where the companion holds its library's names: `.build()` is missing.
 */
export interface CallBuildFirst {
  readonly [Unbuilt]: "call `.build()` to get the companion";
}

/**
 * What `Val.companion` returns, which its steps add to and `.build()` closes.
 *
 * Inferred, not written: it is exported so your own declarations can name it.
 *
 * `option` comes first. The first half then sets up the gates, in this order: `implSeal`, then
 * `implCreate`. Each comes once. The second half registers members, in any order: `impl` and
 * `implAssoc` any number of times, and `implTrait` for each trait. Its first step ends the first
 * half, and each step's function receives the members registered before it.
 *
 * `implSeal` and `implCreate` are separate steps because a seal cannot change the payload.
 * Generating ids, timestamps and the like belongs in `create`, whose payload is then sealed like any
 * other.
 */
export type ValBuilder<
  V extends AnyVal,
  N = undefined,
  F = undefined,
  O extends Options = [],
  T extends CompanionMembers<V> = Record<never, never>,
  D extends Taken = never,
  A = Record<never, never>,
> = {
  readonly seal: CallBuildFirst;
  readonly create: CallBuildFirst;
  readonly patch: CallBuildFirst;
  /**
   * Closes the chain and returns the companion. The builder holds the steps alone: `seal`,
   * `create`, `patch` and the members are the companion's.
   */
  build: Build<
    MissingOf<V, T> | Unregistered<HiddenBy<O[number]>, "seal" | Created<N> | keyof T | keyof A>,
    Companion<V, T, N, F, O, A>
  >;
  /**
   * Adds `Private` or `Unpatchable`. Write it once, first, before `implSeal` and before a plugin
   * that registers something. Join several options with `|`.
   *
   * `Private` hides `seal`, `create`, `fromRaw` or a member from the companion. `Unpatchable`
   * restricts the companion's `patch`, and the `patch` that a step's function receives.
   */
  option: First<
    D,
    <X extends CompanionOption<V> = never>(
      ...none: NoOption<X, Unhideable<V>>
    ) => ValBuilder<V, N, F, [...O, X], T, D | "option", A>
  >;
} & ("members" extends D ? unknown : FirstHalf<V, N, F, O, D, A>) & {
    /**
     * Collects the members the function returns. Write it any number of times. Everything the
     * library reserves has its own step.
     *
     * The function receives `seal`, `create` where `.implCreate` registered one, `patch` for an
     * object payload, and the members that earlier steps registered. A {@link ValRecord}'s receives
     * `fromEntries`, `set`, `delete`, `has`, `keys`, `values` and `entries` in place of `seal` and
     * `patch`. A member calling another member
     * that the same function returns references the companion and annotates its return type.
     *
     * A member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}. Called with the value last, a generic member loses its type parameters. To keep them, call it with the value first inside a function: `pipe(u, (v) => User.pick(v, "name"))`.
     */
    // A separate step because TypeScript cannot infer type arguments partially. A trait's
    // member is registered, so `.impl` may not register one over it: the type would keep the
    // trait's signature while `dyn` kept calling what `implTrait` recorded. `ThisType`
    // types `this` as `undefined`, its value at run time.
    impl: <M extends CompanionMembers<V>>(
      fns: (
        supplied: NoInfer<Supplied<V, N, F, O, T, A>>,
      ) => Grown<keyof T | keyof A | Promised<V>, M> &
        Arity<M, Wired | RecordNames<V>> &
        ThisType<undefined>,
    ) => ValBuilder<V, N, F, O, Own<M, CompanionMembers<V>> & T, D | "members", A>;
    /**
     * Collects the members the function returns that do not take the Val first: `fromRow`,
     * `parse`, a constant, written as `zero: () => …`. Write it any number of times.
     *
     * The function receives what the function passed to `.impl` receives. A member calling another member
     * that the same function returns references the companion and annotates its return type.
     *
     * A member can be called with its first argument first, or last: `Money.scaled(5, 2)` or
     * `Money.scaled(2)(5)`. A member taking one argument or none has no second form.
     */
    implAssoc: <M extends AssocMembers & RecordMembers<V>>(
      fns: (
        supplied: NoInfer<Supplied<V, N, F, O, T, A>>,
      ) => Grown<keyof T | keyof A | Promised<V> | RecordNames<V>, M> &
        LooseArity<M, Wired | RecordNames<V>> &
        ThisType<undefined>,
    ) => ValBuilder<V, N, F, O, T, D | "members", A & Own<M, AssocMembers>>;
    /**
     * Applies a plugin, a function over the steps. A plugin that adds `Unpatchable` comes before
     * the members. See `CompanionPlugin.create`.
     */
    use: <B extends Additions>(
      plugin: Plugin<PluginState<V, N, F, O>, B> &
        NoInfer<
          Pluggable<
            B,
            D,
            keyof T | keyof A | Wired | RecordNames<V> | Promised<V, B["traits"]>,
            TraitsOf<V>,
            PluginSeal<V, B["seal"]>,
            PatchableKeys<V>,
            Unhideable<V>
          >
        >,
    ) => ValBuilder<
      V,
      Or<B["creator"], N>,
      Or<B["seal"], F>,
      [...O, B["options"]],
      T & B["members"],
      // A plugin's `option` leaves the chain's own `option` open.
      D | Extract<B["steps"], Exclude<Taken, "option">>,
      A & B["assoc"]
    >;
    /**
     * Implements a trait the type declares. A function passed as the second argument returns the
     * members the trait leaves open, and any override of its non-`Final` defaults, with
     * their first parameter fixed to the Val as everywhere else. A trait that leaves no member
     * open needs no second argument.
     *
     * A member the trait declared `Final` is not returned here. It arrives unchanged, and
     * nothing can override it.
     *
     * A member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}.
     */
    implTrait: <Tr extends LoneTrait<Tr>, G, I extends Implement<Tr, G, V>>(
      trait: Takes<V, Tr, T & A, Complete<Tr, G>>,
      ...impl: Passes<Tr, G, I, Supplied<V, N, F, O, T, A>, keyof T | keyof A>
    ) => ValBuilder<V, N, F, O, T & Unbound<MembersOf<Tr>, V>, D | "members", A>;
  };

/**
 * The steps that set up the gates. A step already taken is gone, and one written too late takes
 * the reason as its parameter.
 */
type FirstHalf<
  V extends AnyVal,
  N,
  F,
  O extends Options,
  D extends Taken,
  A,
> = ("implSeal" extends D
  ? unknown
  : {
      /**
       * Replaces the seal. Its first parameter is the read-only payload, and calling the second, `sealed()`,
       * brands that payload and copies it. To take any other input, or to change the payload, add an
       * `.implAssoc` member that builds the payload and calls the companion's `seal` (or
       * `fromEntries` for a {@link ValRecord}).
       */
      // `A` and `R` are separate, so that TypeScript infers a generic helper's type parameters here.
      // Inferred as one function type, the helper stays generic, and its return is read as
      // `unknown`. `A` is the whole parameter list, because inferring the first parameter alone
      // gives the payload in place of the helper's own parameter type. `NoInfer` is for the type
      // cost.
      implSeal: "implCreate" extends D
        ? (
            seal: "write `implSeal` before `implCreate`",
          ) => ValBuilder<V, N, F, O, Record<never, never>, D>
        : <A extends readonly unknown[] = [value: SeedOf<V>, sealed: () => V], R = unknown>(
            seal: ((...args: A) => R) & NoInfer<CheckedSeal<V, A, R>>,
          ) => ValBuilder<V, N, (...args: A) => R, O, Record<never, never>, D | "implSeal">;
    }) &
  ("implCreate" extends D
    ? unknown
    : {
        /**
         * Registers a function that creates a payload (or entries for a {@link ValRecord}), as
         * `create`. Any arguments in, a payload or entries out.
         */
        // The first signature infers the whole function. Its `never[]` parameters let an unannotated
        // parameter take the type of its default. The second is for a function whose type is a type
        // parameter, as in `<F extends (id: string) => SeedOf<User>>(f: F) => ….implCreate(f)`.
        // `CheckedCreate` stays deferred for it, so the first signature rejects it. The second one's
        // `(...args: P) => SourceOf<V>` is there for the error, which names the missing field.
        implCreate: {
          <G extends (...args: never[]) => SourceOf<V>>(
            create: CheckedCreate<SourceOf<V>, G>,
          ): ValBuilder<V, G, F, O, Record<never, never>, D | "implCreate", A>;
          <P extends readonly unknown[], R>(
            create: ((...args: P) => R) &
              ((...args: P) => SourceOf<V>) &
              CheckedReturn<SourceOf<V>, R>,
          ): ValBuilder<
            V,
            (...args: P) => unknown,
            F,
            O,
            Record<never, never>,
            D | "implCreate",
            A
          >;
        } & {
          /**
           * A `create` that bypasses the seal and returns the Val, for a payload the seal always
           * accepts, such as a random id. Takes no arguments. Development still runs the seal, and
           * throws if it rejects the payload.
           */
          // The return is not inferred, so a returned literal or tuple is typed by the payload. With
          // the default `[]`, the return of a function generic in its return alone is typed so too.
          noseal: <P extends readonly unknown[] = []>(
            create: ((...args: P) => SourceOf<V>) & NoArguments<P>,
          ) => ValBuilder<V, Unsealed, F, O, Record<never, never>, D | "implCreate", A>;
        };
      });

export const isObject = (v: unknown): v is object => typeof v === "object" && v !== null;

/** Returns the object it is given, so a subclass's private field is defined on that object. */
// oxlint-disable-next-line typescript/no-extraneous-class -- the class exists for its constructor
class Stamp {
  constructor(value: object) {
    return value;
  }
}

const isObjectShaped = (v: unknown): v is Record<string, unknown> =>
  isObject(v) && !Array.isArray(v);

const assertPlainObject = (value: object): void => {
  const proto = Object.getPrototypeOf(value) as object | null;
  if (proto !== Object.prototype && proto !== null) {
    const name = (value.constructor as { name?: string } | undefined)?.name;
    throw new TypeError(
      `a Val holds plain objects only; received ${name ? `an instance of ${name}` : "an object with a prototype"}`,
    );
  }
};

/**
 * Compares the payloads of two values deeply. The first argument fixes the Val type accepted by
 * the second, so values with different brands cannot be compared by an ordinary call.
 *
 * - independent of key order
 * - ignores keys whose value is `undefined` (`{ a: undefined }` equals `{}`)
 * - `NaN` equals `NaN`, and `-0` equals `0`
 */
export const equals: <V extends AnyVal>(a: V, b: NoInfer<V>) => boolean = function equals(
  a: unknown,
  b: unknown,
): boolean {
  if (a === b) return true;
  // `-0` and `0` are already equal via `===`, which matches JSON round-tripping
  // (`JSON.stringify(-0)` is `"0"`), so only NaN is left to handle.
  if (!isObject(a) || !isObject(b)) return Number.isNaN(a) && Number.isNaN(b);
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  if (Array.isArray(a)) {
    if (a.length !== y["length"]) return false;
    for (let i = 0; i < a.length; i++) {
      if (!equals(x[i], y[i])) return false;
    }
    return true;
  }

  const keys = definedKeys(x);
  return (
    keys.length === definedKeys(y).length &&
    keys.every((k) => Object.hasOwn(y, k) && equals(x[k], y[k]))
  );
};

const definedKeys = (value: Record<string, unknown>): string[] =>
  Object.keys(value).filter((k) => value[k] !== undefined);

// Public callers compare Vals. Custom-seal checks compare snapshots whose children are unknown.
const equalsUnknown = equals as (a: unknown, b: unknown) => boolean;

/**
 * The nodes this module built. Subtrees are immutable, so recognizing one lets a derivation
 * copy only the path down to what changed and share everything below it.
 *
 * Leaves are recorded too. A record costs about 4x a lookup and never earns that back in
 * copying time, but frameworks compare identity: without it every small nested Val gets a new
 * identity on each `patch`, and a memoized component re-renders for a change it never saw.
 *
 * Missing a node costs a copy, never correctness, so the mark can be lost across a
 * `structuredClone` or a JSON round trip with nothing to repair.
 *
 * The mark is a private field on the node itself. A spread does not copy it, nothing outside
 * this module can read or forge it, and the node stays a plain object. A non-extensible node
 * gets no mark, so a copy that reaches it copies it.
 */
class Owned extends Stamp {
  // oxlint-disable-next-line no-unused-private-class-members -- read through `in`
  #owned = true;
  static has = (value: object): boolean => #owned in value;
}

/**
 * The nodes a seal returned: the roots of Vals. A {@link Draft} stops at one, so a recipe assigns a
 * Val its own seal built rather than editing one.
 *
 * A seal that receives a node this module owns but that is no root copies its top level, so the
 * mark never lands on a node another value shares as a plain subtree.
 */
class Root extends Stamp {
  // oxlint-disable-next-line no-unused-private-class-members -- read through `in`
  #root = true;
  static has = (value: object): boolean => #root in value;
}

/** Roots adopted by production `nocopy`. Their descendants are indexed only if a copy needs it. */
class Adopted extends Stamp {
  // oxlint-disable-next-line no-unused-private-class-members -- read through `in`
  #adopted = true;
  static has = (value: object): boolean => #adopted in value;
}

const unsnapshotable = Symbol("unsnapshotable seal input");
type SealSnapshot = Primitive | undefined | object | typeof unsnapshotable;

/**
 * Returns a plain, inert view of what a custom seal can observe. This is deliberately best-effort:
 * a class instance, a cyclic object and one whose getters throw can all fit the payload's type.
 * Those inputs still go to the custom seal, with this development check skipped.
 *
 * `Object.keys` and ordinary reads match the copy's observable surface. In particular, a Proxy is
 * not rejected merely for being a Proxy; stable reactive proxies snapshot like plain objects.
 */
const snapshotSealInput = (input: unknown): SealSnapshot => {
  const active = new WeakSet<object>();

  const snapshot = (value: unknown): SealSnapshot => {
    if (!isObject(value)) {
      return typeof value === "function" || typeof value === "symbol"
        ? unsnapshotable
        : (value as Primitive | undefined);
    }
    // Sealed already, so frozen, and the same node before and after.
    if (Owned.has(value)) return value;
    if (active.has(value)) return unsnapshotable;

    const array = Array.isArray(value);
    if (!array) {
      const prototype: unknown = Object.getPrototypeOf(value);
      if (prototype !== Object.prototype && prototype !== null) return unsnapshotable;
    }

    active.add(value);
    try {
      const out: Record<string, unknown> | unknown[] = array
        ? Array.from({ length: (value as unknown[]).length })
        : {};
      for (const key of Object.keys(value)) {
        const child = snapshot((value as Record<string, unknown>)[key]);
        if (child === unsnapshotable) return unsnapshotable;
        if (key === "__proto__") define(out, key, child);
        else (out as Record<string, unknown>)[key] = child;
      }
      return out;
    } finally {
      active.delete(value);
    }
  };

  try {
    return snapshot(input);
  } catch {
    return unsnapshotable;
  }
};

const changedDuringSeal = (): never => {
  throw new TypeError("The payload changed while the custom seal was running.");
};

const rejectedUnsealed = (): never => {
  throw new TypeError("The seal rejected a payload from `.implCreate.noseal`.");
};

/**
 * Builds the recursive deep copy, in an owning and a non-owning form.
 *
 * `owning` is closed over rather than passed, so it cannot change underneath a copy in progress:
 * copying runs a payload's getters, which is someone else's code and can seal or unwrap.
 *
 * Values are frozen in development only. Breaking `readonly` takes a cast, and with nodes shared
 * that write lands in every value holding the node. Freezing adds 25-30% to the copy (notes §7.1)
 * and buys nothing at run time, so production skips it.
 */
const deepCopy = (owning: boolean) => {
  const copy = <T>(value: T, root = false): T => {
    if (!isObject(value)) return value;
    // An adopted root carries `Root` too, and is indexed on first reuse.
    if (owning && (Root.has(value) || (!root && Owned.has(value)))) {
      indexAdopted(value);
      return value;
    }

    let out: unknown;

    if (Array.isArray(value)) {
      out = (value as unknown[]).map((child) => copy(child));
    } else {
      const source = value as Record<string, unknown>;

      if (development) assertPlainObject(source);

      // A spread clones the whole level at once, which V8 does far faster than key by key. It
      // defines `__proto__` as an own key, so assigning that key below writes the own key, not the
      // prototype. Each child that is an object is then copied.
      const target: Record<string, unknown> = { ...source };
      for (const key of Object.keys(target)) {
        const child = target[key];
        if (isObject(child)) target[key] = copy(child);
      }
      out = target;
    }

    if (owning) {
      // oxlint-disable-next-line no-new -- the new instance is `out`, now marked
      new Owned(out as object);
      // oxlint-disable-next-line no-new -- the new instance is `out`, now marked
      if (root) new Root(out as object);
      if (development) Object.freeze(out);
    }
    return out as T;
  };
  return copy;
};

/**
 * Deep-copies a payload and takes ownership: reuses nodes this module owns, records the ones it
 * makes, freezes them in development.
 *
 * Recorded here rather than in `seal` because this is where the nodes are. A seal sees only the
 * root, so a list of 200 Vals would get a new array on every derive, at 10x the cost and with a
 * new identity for anything memoized on it.
 */
const owned = deepCopy(true);
export const own = <T>(value: T): T => owned(value, true);

/**
 * Gives a production-adopted graph the same ownership index a copied graph gets eagerly.
 * This is intentionally deferred: `nocopy` itself remains O(1) in production.
 */
const indexAdopted = (root: object): void => {
  // A field cannot be removed, so the root keeps its `Adopted` mark. Its `Owned` mark shows that it
  // is indexed already.
  if (!Adopted.has(root)) return;
  const seen = new Set<object>();
  // A marked node's descendants are marked already, except non-extensible ones, which cannot carry
  // a mark, so the walk stops there.
  const visit = (value: unknown): void => {
    if (!isObject(value) || Owned.has(value) || seen.has(value)) return;
    seen.add(value);
    // oxlint-disable-next-line no-new -- the new instance is `value`, now marked
    if (Object.isExtensible(value)) new Owned(value);
    for (const key of Object.keys(value)) visit((value as Record<string, unknown>)[key]);
  };
  visit(root);
};

/** Adopt a caller-owned payload. Development validates and freezes every node before returning. */
export const adopt = <T>(value: T): T => {
  if (!isObject(value)) return value;
  if (Owned.has(value)) return own(value);

  if (development) {
    const active = new WeakSet<object>();
    const done = new Set<object>();
    const visit = (node: unknown): void => {
      if (!isObject(node) || Owned.has(node) || done.has(node)) return;
      if (active.has(node)) throw new TypeError("a Val payload cannot contain a cycle");
      active.add(node);
      try {
        if (!Array.isArray(node)) assertPlainObject(node);
        for (const key of Reflect.ownKeys(node)) {
          const descriptor = Object.getOwnPropertyDescriptor(node, key);
          if (!descriptor || "get" in descriptor || "set" in descriptor) {
            throw new TypeError("a Val payload cannot contain accessor properties");
          }
          visit(descriptor.value);
        }
        done.add(node);
      } finally {
        active.delete(node);
      }
    };
    visit(value);

    // Runs only once the whole graph is checked, so a rejected payload is left as it was.
    for (const node of done) {
      if (Object.isExtensible(node)) {
        // oxlint-disable-next-line no-new -- the new instance is `node`, now marked
        new Owned(node);
        // oxlint-disable-next-line no-new -- the new instance is `node`, now marked
        if (node === value) new Root(node);
      }
      Object.freeze(node);
    }
  }

  // A non-extensible payload cannot carry a mark, so `own` copies it once, and derivations share
  // the copy's nodes. This runs after the checks above, so a frozen payload throws the same errors
  // as an unfrozen one.
  if (!Object.isExtensible(value)) return own(value);
  if (!development && !Adopted.has(value)) {
    // oxlint-disable-next-line no-new -- the new instance is `value`, now marked
    new Adopted(value);
    // oxlint-disable-next-line no-new -- the new instance is `value`, now marked
    new Root(value);
  }
  return value;
};

/** A plain deep copy. What `Val.unwrap` hands back is not the library's. */
const detach = deepCopy(false);

/**
 * A variant's payload is spread with its tag before the copy, which would drop a prototype unseen
 * and turn a string into a character map. Throws in production too, like `patch`. Only the message
 * and the prototype check are development-only, as in the copy.
 */
// Below `development`: a read above its declaration keeps the minifier from folding it, and every
// development-only branch then ships.
export const assertVariantPayload = (value: unknown): void => {
  if (!isObjectShaped(value)) {
    throw new TypeError(development ? "an enum variant's payload is a plain object" : undefined);
  }
  if (development) assertPlainObject(value);
};

/**
 * Assignment would move a `__proto__` key into the prototype rather than keep it an own property,
 * so a payload's keys go through here. The library's own keys and the members are assigned.
 */
export const define = <T extends object>(target: T, key: string, value: unknown): T => {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
  return target;
};

/** A step's function: the members it returns from the gates it receives. */
type Members = (supplied: object) => Record<string, unknown>;

/** What one step registers. `loose` is as in {@link createMembers}. */
type MemberStep = { fns?: Members; loose?: boolean; trait?: TraitSide };

type TraitSide = {
  [Shared]: Record<string, unknown>;
  [Traits]: (companion: object, value: unknown) => unknown;
};

/** What a builder's steps registered: a Val's, an enum's, or one of its variants'. */
export type Registered<P = unknown> = {
  seal?: (value: P, sealed: () => unknown) => unknown;
  create?: AnyFn;
  noseal?: boolean;
  /** In the order written, since a step's function receives what the ones before it returned. */
  members?: MemberStep[];
};

/**
 * Runs a recipe on a draft of `base`, and returns the changed tree, or `base` itself when the
 * recipe changed nothing. A plain object child is drafted when first read. A Val, an array and a
 * primitive are returned as they are, so the recipe replaces them by assignment.
 */
const drafted = (
  base: Record<string, unknown>,
  recipe: (draft: unknown) => void,
  revokes: (() => void)[],
): unknown => {
  const finishers = new Map<unknown, () => unknown>();
  // An assigned value may hold drafts, as a spread of one does. Each is swapped for the node it
  // stands for, so an unchanged subtree stays shared.
  const finish = (value: unknown): unknown => {
    if (finishers.has(value)) return finishers.get(value)!();
    // Only the root draft exists, so no assigned value can hold one.
    if (finishers.size < 2 || !isObject(value) || Owned.has(value)) return value;
    let out = value as Record<string, unknown>;
    for (const key of Object.keys(value)) {
      const child = (value as Record<string, unknown>)[key];
      const done = finish(child);
      if (Object.is(done, child)) continue;
      if (out === value)
        out = (Array.isArray(value) ? [...(value as unknown[])] : { ...value }) as never;
      out[key] = done;
    }
    return out;
  };
  const draft = (node: Record<string, unknown>): object => {
    const own = new Map<PropertyKey, unknown>();
    const read = (key: PropertyKey): unknown => {
      if (own.has(key)) return own.get(key);
      const value = node[key as string];
      if (!isObjectShaped(value) || Root.has(value)) return value;
      const child = draft(value);
      own.set(key, child);
      return child;
    };
    const { proxy, revoke } = Proxy.revocable(
      {},
      {
        get: (_, key) => read(key),
        set: (_, key, value) => (own.set(key, value), true),
        // A payload's keys are all required and listed, so the node's own are the draft's.
        has: (_, key) => key in node,
        ownKeys: () => Reflect.ownKeys(node),
        getOwnPropertyDescriptor: (_, key) =>
          key in node
            ? { value: read(key), writable: true, enumerable: true, configurable: true }
            : undefined,
      },
    );
    revokes.push(revoke);
    finishers.set(proxy, () => {
      let next = node;
      for (const [key, given] of own) {
        const value = finish(given);
        if (Object.is(value, node[key as string])) continue;
        if (next === node) next = { ...node };
        next[key as string] = value;
      }
      return next;
    });
    return proxy;
  };
  const root = draft(base);
  recipe(root);
  return finish(root);
};

/**
 * A companion holding what the steps registered, plus the user's own members.
 *
 * Everything that produces a value goes through `seal`: the registered one, or a copy when the
 * type did not replace it. Nothing is copied before that. The one deep copy happens in the
 * default seal, which a custom one calls with no argument.
 *
 * `gates` replaces `seal` and `patch` with the members it builds from the seal, ahead of the
 * steps' functions, which receive them.
 */
export const attach = (
  registered: Registered,
  gates?: (seal: (value: unknown) => unknown) => Record<string, unknown>,
): Record<string, unknown> => {
  const target: Record<string, unknown> = {};
  const { create, noseal, seal: custom } = registered;
  const sealedWith = (terminal: (value: unknown) => unknown): ((value: unknown) => unknown) =>
    custom
      ? development
        ? (value) => {
            const before = snapshotSealInput(value);
            const check = (current: unknown): void => {
              if (before === unsnapshotable || current === unsnapshotable) return;
              if (!equalsUnknown(before, current)) changedDuringSeal();
            };

            return custom(value, () => {
              // Checked before `terminal` too, so that `nocopy` does not freeze a changed payload.
              check(snapshotSealInput(value));
              const sealed = terminal(value);
              check(sealed);

              return sealed;
            });
          }
        : (value) => custom(value, () => terminal(value))
      : terminal;
  const seal = sealedWith(own);
  const nocopy = sealedWith(adopt);
  // Development runs the seal anyway, and throws unless the seal calls the default seal.
  const unsealed = (terminal: (value: unknown) => unknown): ((value: unknown) => unknown) =>
    custom && development
      ? (value) => {
          const result: { sealed?: unknown } = {};
          sealedWith((payload) => (result.sealed = terminal(payload)))(value);
          return "sealed" in result ? result.sealed : rejectedUnsealed();
        }
      : terminal;
  // A derivation that changed nothing returns the value it started from, so a framework comparing
  // by identity sees no update. A custom seal owns the return shape, so the value goes back
  // through it: the copy inside recognizes the node and returns the same one.
  const keep: (value: unknown) => unknown = custom ? seal : (value) => value;

  if (create) {
    const [copying, adopting] = noseal ? [unsealed(own), unsealed(adopt)] : [seal, nocopy];
    const created = (...args: never[]) => copying(create(...args));
    created.nocopy = (...args: never[]) => adopting(create(...args));
    target["create"] = created;
  }
  if (gates) Object.assign(target, gates(seal));
  else attachGates(target, seal, nocopy, keep);

  register(registered, target);
  return target;
};

/** Puts `seal` and `patch` on a companion. */
const attachGates = (
  target: Record<string, unknown>,
  seal: (value: unknown) => unknown,
  nocopy: (value: unknown) => unknown,
  keep: (value: unknown) => unknown,
): void => {
  // Without a custom seal, `seal` is the copy itself, and this gives it the `nocopy` `Val.of` has.
  define(seal, "nocopy", nocopy);
  target["seal"] = seal;

  // Same idea for a registered derivation, which cannot reach the companion it is being
  // defined on: the seal arrives as its third argument.
  target["patch"] = dual((value: unknown, recipe: (draft: unknown) => void) => {
    // The type leaves `patch` off a primitive or array Val, so reaching this takes a cast.
    // Still throws in production: without the guard the spread seals an object, turning a
    // number into `{}` and a string into a character map. Only the message is development-only.
    if (!isObjectShaped(value)) {
      throw new TypeError(
        development ? "`patch` is only available for object-shaped Vals." : undefined,
      );
    }
    indexAdopted(value);
    // Revoked even where the recipe throws, so no draft outlives it.
    const revokes: (() => void)[] = [];
    try {
      const next = drafted(value, recipe, revokes);
      return Object.is(next, value) ? keep(value) : seal(next);
    } finally {
      for (const revoke of revokes) revoke();
    }
  });
};

/**
 * Runs the steps' functions once the gates exist, and adds what each returns to `members`, which the
 * next one receives. An enum's `members` starts as a copy of its `gates`. A Val's is the same object.
 *
 * The record under {@link Traits} is what a trait's `dyn` reads, and keeping it here means `val.ts`
 * never imports `trait.ts`.
 */
export const register = (
  { members: steps = [] }: Registered,
  gates: Record<PropertyKey, unknown>,
  members: object = gates,
): void => {
  const traits = (gates[Traits] = {});
  for (const { fns, loose, trait } of steps) {
    const own = { ...trait?.[Shared], ...fns?.(members) };
    if (trait) {
      Object.assign(traits, own);
      gates["dyn"] ??= (value: unknown) => trait[Traits](gates, value);
    }
    Object.assign(members, createMembers(own, loose));
  }
};

const recorded = Symbol();

/**
 * The steps on a builder, each handing what it registers to `grow`. `registered` is what the steps
 * before it registered. The order of the steps is the type's to enforce.
 */
export const steps = <P>(
  registered: Registered<P> | undefined,
  grow: (change: Registered<P>) => object,
) => {
  const add = (step: MemberStep) => grow({ members: [...(registered?.members ?? []), step] });
  return {
    implSeal: (seal: NonNullable<Registered<P>["seal"]>) => grow({ seal }),
    implCreate: Object.assign((create: AnyFn) => grow({ create, noseal: false }), {
      // The types accept some functions with parameters, such as `<A extends string[]>(...a: A) => …`.
      // The arguments are dropped, so `["x"].map(User.create)` cannot pass input that bypasses the seal.
      noseal: (create: AnyFn) => grow({ create: () => create(), noseal: true }),
    }),
    impl: (fns: Members) => add({ fns }),
    // A variant's step returns the enum's builder, so a plugin takes a builder that only records.
    use: (plugin: (steps: object) => Record<typeof recorded, Registered<P>>) =>
      grow(plugin(builder({ ...registered } as Registered, true))[recorded]),
    implTrait: (trait: TraitSide, fns?: Members) => add({ trait, ...(fns && { fns }) }),
    implAssoc: (fns: Members) => add({ fns, loose: true }),
    // An option exists only in the types.
    option: () => grow({}),
  };
};

/**
 * One builder state: what the steps registered so far. Inside a plugin, `record` replaces `build`
 * with an internal key so a plugin cannot build the companion.
 */
const builder = (registered: Registered, record?: boolean): Record<PropertyKey, unknown> => ({
  ...steps(registered, (change) => builder({ ...registered, ...change }, record)),
  ...(record ? { [recorded]: registered } : { build: () => attach(registered) }),
});

/**
 * Rejects a variant and the union it belongs to. An enum's companion holds one frame per variant,
 * and a second companion beside it bypasses the enum's seal and the tag it writes.
 *
 * Self-referential, so the message arrives at the type argument rather than at the call (notes
 * §11.2).
 */
type NotEnum<V> = [V] extends [AnyEnum]
  ? Invalid<"a variant is built by its enum's companion">
  : NotCollection<V>;

/** Rejects a {@link ValRecord}, whose `fromEntries` builds the value from entries. */
// `never` is a `V` inferred from nothing, which reads no payload.
type NotCollection<V> = [Declared<V>] extends [never]
  ? unknown
  : [Declared<V>] extends [Collection]
    ? Invalid<"a record is built by `Val.Record.companion`">
    : unknown;

/**
 * A record's builder. Its companion trades `seal` and `patch` for `fromEntries` and the members that
 * derive a record, each going through the seal. Only `Val.Record.companion` reaches it, so a bundle
 * without it leaves it out.
 */
const recordBuilder = (registered: Registered): object => ({
  ...steps(registered, (change) => recordBuilder({ ...registered, ...change })),
  build: () => {
    const { create } = registered;
    const has = (from: object, key: string): boolean => Object.hasOwn(from, key);
    return attach(
      {
        ...registered,
        ...(create && {
          create: (...args: never[]) =>
            Object.fromEntries(create(...args) as Iterable<readonly [string, unknown]>),
        }),
      },
      (seal) => ({
        fromEntries: (entries: Iterable<readonly [string, unknown]>) =>
          seal(Object.fromEntries(entries)),
        has: dual(has),
        delete: dual((from: Record<string, unknown>, key: string) =>
          seal(
            has(from, key)
              ? Object.fromEntries(Object.entries(from).filter(([k]) => k !== key))
              : from,
          ),
        ),
        keys: Object.keys,
        values: Object.values,
        entries: Object.entries,
        set: dual((from: Record<string, unknown>, key: string, value: unknown) =>
          seal(has(from, key) && Object.is(from[key], value) ? from : { ...from, [key]: value }),
        ),
      }),
    );
  },
});

/** Accepts a {@link ValRecord} only. */
type IsValRecord<V> = [Declared<V>] extends [Collection]
  ? unknown
  : Invalid<"`Val.Record.companion` builds a `Val.Record`">;

/** Bundles a {@link ValRecord}'s `fromEntries`, `set`, `delete`, `has` and members. See {@link companion}. */
export const recordCompanion = <
  V extends AnyVal & IsValRecord<V> & OneVal<V, "a companion builds one Val"> = never,
>(): [V] extends [never]
  ? Invalid<"name the record: `Val.Record.companion<R>()`">
  : ValBuilder<V> => recordBuilder({}) as never;

// The key is the error message. For a union of Vals, the checker reports the key as missing. A Val
// with a boolean payload is a union of two types with one brand, so the check compares brands.
type OneVal<V, M extends string> = {
  readonly [
    K in M as IsUnion<V extends Phantom<infer B, unknown> ? B : never> extends true ? K : never
  ]: never;
};

/**
 * The default seal, with the type named explicitly: brand the payload and copy it. `seal` on a
 * companion without `.implSeal` does the same thing; only the type differs.
 */
export const of = /* @__PURE__ */ Object.assign(own as Of, {
  /**
   * Uses a payload without copying it. The caller must ensure it will not change.
   */
  nocopy: adopt as Of,
});

// `V` is `never` when left out: the argument names no Val to infer it from.
type Of = <V extends AnyVal & NotCollection<V> & OneVal<V, "`Val.of` builds one Val"> = never>(
  value: [V] extends [never] ? Invalid<"name the Val: `Val.of<V>(value)`"> : SeedOf<V>,
) => V;

/**
 * A plain, mutable copy of the payload, for code that does not know about `readonly`.
 */
// It copies because the brand is phantom: a Val is its payload at run time, so returning that
// object under a mutable type would put the caller's writes into the value.
export const unwrap = detach as <V extends AnyVal>(value: V) => PayloadOf<V>;

/**
 * Bundles a type's `seal` and members. `V` is given as a type argument; the steps infer the rest.
 */
// Constructors get their own steps rather than sitting in `.impl`, which fixes every function's
// first parameter to the Val. A constructor does not fit that shape.
export const companion = <
  V extends AnyVal & NotEnum<V> & OneVal<V, "a companion builds one Val"> = never,
>(): [V] extends [never] ? Invalid<"name the Val: `Val.companion<V>()`"> : ValBuilder<V> =>
  builder({}) as never;
