import type { Arity, Dual, LooseArity } from "./dual/index.ts";
import type { AnyEnum, ByTag, IsWholeEnum, Match, Tag } from "./enum.ts";
import type { Added, DraftKey, NoSeal } from "./keys.ts";
import * as CompanionPlugin from "./namespace/plugin.ts";
import type {
  AnyImpl,
  AnyTrait,
  Closed,
  LoneTrait,
  MembersOf,
  NamesOf,
  Implement,
  Unbound,
} from "./trait.ts";
import type {
  Allowed,
  AnyFn,
  AnyVal,
  AssocMembers,
  CheckedCreate,
  CheckedReturn,
  Collection,
  Complete,
  Drafts,
  First,
  Grown,
  HeldBy,
  HiddenBy,
  Invalid,
  ListedKeys,
  NoArguments,
  NoOption,
  NonFn,
  Own,
  Passes,
  Phantom,
  Primitive,
  Prior,
  Private,
  RecordKey,
  RecordValue,
  Same,
  Sync,
  UnpatchableKeys,
  UnpatchablePhantom,
  Unhidden,
  Unsealed,
  Validate,
  Without,
} from "./val.ts";

// `CompanionBuilderState` without what a plugin requires.
//
// A key's write type is `never`. TypeScript checks a value assigned to `S["payload"]` against the
// constraint's write type, so with a plain `unknown` key a plugin could seal any value.
export interface AnyState {
  /** The Val, the enum or the variant the plugin is applied to. */
  get val(): unknown;
  set val(value: never);
  /** The payload `seal` takes. */
  get payload(): unknown;
  set payload(value: never);
  /**
   * The payload as the function passed to `implSeal` reads it. To read a field there, constrain
   * this key, not `payload`.
   */
  // A constraint on `payload` lets a plugin seal `{ ...payload, name: "" }`, which skips the seal of
  // a `name` that is a Val. The default seal passed to `implSeal` takes no argument.
  get readPayload(): unknown;
  set readPayload(value: never);
  /** What `seal` returns. */
  get sealed(): unknown;
  set sealed(value: never);
  /** What the function passed to `implCreate` returns. */
  get source(): unknown;
  set source(value: never);
  /** The arguments of the `create` a variant has by default. A Val has none, so they are `never`. */
  get args(): readonly unknown[];
  set args(value: never);
  /** The registered `create`, or a variant's default one. `undefined` where there is neither. */
  get create(): unknown;
  set create(value: never);
  // The draft a `patch` recipe takes, without the `Unpatchable` keys, or `undefined`. The key is
  // internal, so a plugin cannot declare a field's type. A type wider than the field's would let
  // `patch` write a value the field's own seal rejects.
  get [DraftKey](): unknown;
  set [DraftKey](value: never);
  /** A record's key. */
  get key(): unknown;
  set key(value: never);
  /** A record's value, as `set` takes it. */
  get value(): unknown;
  set value(value: never);
  /** A record's value, as `values` and `entries` return it. */
  // Separate from `value` for the same reason as `readPayload`.
  get readValue(): unknown;
  set readValue(value: never);
  /** An enum's `match`. */
  get match(): unknown;
  set match(value: never);
  /** An enum's `[Tag]`, holding `match` on a tag string and `key`. */
  get [Tag](): unknown;
  set [Tag](value: never);
  /**
   * `"val"` for a Val or a variant. The functions a step passes depend on it. A record's step
   * passes no `seal`, and only a `"val"`'s step passes `patch`.
   */
  readonly kind: "val" | "record" | "enum";
}

// The `AnyState` a plugin's `S` is inferred as.
export interface StateOf<
  V,
  P,
  R,
  C,
  Args extends readonly unknown[],
  N,
  D,
  K,
  E,
  Kind extends AnyState["kind"],
  ReadP = P,
  ReadE = E,
  M = never,
  BT = never,
> {
  val: V;
  payload: P;
  readPayload: ReadP;
  sealed: R;
  source: C;
  args: Args;
  create: N;
  [DraftKey]: D;
  key: K;
  value: E;
  readValue: ReadE;
  match: M;
  [Tag]: BT;
  kind: Kind;
}

export type None = Record<never, never>;

// What a plugin's steps registered. `sealed` and `create` are as in `AnyState`.
export interface Additions {
  sealed: unknown;
  create: unknown;
  seal: unknown;
  creator: unknown;
  members: unknown;
  assoc: unknown;
  traits: unknown;
  // The names of the members `implTrait` was given beside the trait's own. The companion's type does
  // not show them, but each would replace a member of that name.
  extra: unknown;
  // `"option"`, `"implSeal"`, `"implCreate"`, and `"members"` for every other step.
  steps: unknown;
  // A union of the options, each as `option` took it.
  options: unknown;
}

// The `Additions` before the first step.
export interface Nothing<S extends AnyState> {
  sealed: S["sealed"];
  create: S["create"];
  seal: undefined;
  creator: undefined;
  members: None;
  assoc: None;
  traits: never;
  extra: never;
  steps: never;
  options: never;
}

// The names a plugin's steps took.
export type NamesIn<A extends Additions> = HeldBy<A["members"] | A["assoc"]>;

export type Put<A extends Additions, Change> = {
  [K in keyof Additions]: K extends keyof Change ? Change[K] : A[K];
};

// What a plugin returns.
export interface Plugged<A> {
  readonly [Added]: A;
}

export type Plugin<S extends AnyState, A> = (builder: CompanionBuilder<S>) => Plugged<A>;

export type Copying<F> = F & {
  /** The same, without copying the payload. */
  nocopy: F;
};

// `create` as a step's function receives it. An enum's has no `nocopy`.
export interface Creates<F> {
  val: Copying<F>;
  record: Copying<F>;
  enum: F;
}

export interface PatchGate<V, D, R> {
  <F extends (draft: D) => void>(recipe: F & Sync<F> & OwnDraft<F, D>): (self: V) => R;
  <F extends (draft: D) => void>(value: V, recipe: F & Sync<F> & OwnDraft<F, D>): R;
}

// `Drafts`, but a recipe typed with the draft itself passes first, because `Drafts` cannot compare
// a draft that is still unresolved.
export type OwnDraft<F, D> = F extends (draft: infer P) => unknown
  ? Same<P, D> extends true
    ? unknown
    : Drafts<F, D>
  : unknown;

// What a step's function receives, by `AnyState.kind`. `X` holds the plugin's
// `Unpatchable` keys.
export interface Gates<S extends AnyState, R, X> {
  val: {
    // Not `S["val"]`, although a Val is assignable to its payload: a plugin that requires a field
    // could then seal `{ ...self, name: "" }`.
    seal: Copying<(value: S["payload"]) => R>;
    // `never` where the Val has no `patch`. With `undefined`, a generic plugin could not call
    // `patch` on any Val.
    patch: [S[typeof DraftKey]] extends [undefined]
      ? never
      : PatchGate<S["val"], Without<S[typeof DraftKey], X>, R>;
  };
  enum: {
    seal: (value: S["payload"]) => R;
    match: S["match"];
    readonly [Tag]: S[typeof Tag];
  };
  record: {
    fromEntries: (entries: S["source"]) => R;
    set: Dual<(record: S["val"], key: S["key"], value: S["value"]) => R, S["val"]>;
    delete: Dual<(record: S["val"], key: S["key"]) => R, S["val"]>;
    has: Dual<(record: S["val"], key: S["key"]) => boolean, S["val"]>;
    keys: (record: S["val"]) => readonly S["key"][];
    values: (record: S["val"]) => readonly S["readValue"][];
    entries: (record: S["val"]) => readonly (readonly [S["key"], S["readValue"]])[];
  };
}

export type Supplied<S extends AnyState, A extends Additions> = Gates<
  S,
  A["sealed"],
  UnpatchableKeys<A["options"]>
>[S["kind"]] & { create: A["create"] } & Prior<S["val"], A["members"], A["assoc"]>;

/** `CompanionMembers`, for a value whose type is not known yet. */
type PluginMembers<V> = AssocMembers & {
  // oxlint-disable-next-line no-explicit-any -- as in `CompanionMembers`
  [key: string]: ((value: V, ...rest: any[]) => unknown) | NonFn;
};

/** The builder a plugin receives, with the state `S`. */
// No conditional type here reads `S`. A plugin is written before `S` is known, and TypeScript
// leaves such a type unresolved, which would hide every step behind it. What needs the Val is
// checked by `use`, where the Val is known. The types of `patch` and of `create` after `implSeal`
// are the exceptions. A plugin cannot call that `create` before the Val is known, because only a
// variant has one.
export interface CompanionBuilder<S extends AnyState, A extends Additions = Nothing<S>> {
  readonly [Added]: A;
  /** Replaces the seal. It comes first. */
  implSeal: [Exclude<A["steps"], "option">] extends [never]
    ? <
        P extends readonly unknown[] = [value: S["readPayload"], sealed: () => S["sealed"]],
        R = unknown,
      >(
        seal: (...args: P) => R,
      ) => CompanionBuilder<
        S,
        Put<
          A,
          {
            sealed: R;
            create: [S["args"]] extends [never]
              ? undefined
              : Creates<(...args: S["args"]) => R>[S["kind"]];
            seal: (...args: P) => R;
            steps: A["steps"] | "implSeal";
          }
        >
      >
    : Invalid<"`implSeal` is the first step, and comes once">;
  /** Registers a function that creates a payload, as `create`. */
  implCreate: [Exclude<A["steps"], "option" | "implSeal">] extends [never]
    ? {
        // Two signatures, for the reason given at `Val`'s `implCreate`.
        <G extends (...args: never[]) => S["source"]>(
          create: CheckedCreate<S["source"], G>,
        ): CompanionBuilder<
          S,
          Put<
            A,
            {
              create: Creates<(...args: Parameters<G>) => A["sealed"]>[S["kind"]];
              creator: G;
              steps: A["steps"] | "implCreate";
            }
          >
        >;
        <P extends readonly unknown[], R>(
          create: ((...args: P) => R) &
            ((...args: P) => S["source"]) &
            CheckedReturn<S["source"], R>,
        ): CompanionBuilder<
          S,
          Put<
            A,
            {
              create: Creates<(...args: P) => A["sealed"]>[S["kind"]];
              creator: (...args: P) => unknown;
              steps: A["steps"] | "implCreate";
            }
          >
        >;
      } & {
        /** A `create` that bypasses the seal and returns the Val. Takes no arguments. */
        noseal: <X extends readonly unknown[] = [], P extends S["source"] = S["source"]>(
          create: ((...args: X) => P) & NoArguments<X>,
        ) => CompanionBuilder<
          S,
          Put<
            A,
            {
              create: Creates<() => S["val"]>[S["kind"]];
              creator: Unsealed & { payload: P };
              steps: A["steps"] | "implCreate";
            }
          >
        >;
      }
    : Invalid<"`implCreate` comes before the members, and comes once">;
  /** Adds members that take the Val first. */
  impl: <M extends PluginMembers<S["val"]>>(
    fns: (
      supplied: NoInfer<Supplied<S, A>>,
    ) => Grown<NamesIn<A>, M> & Arity<M> & ThisType<undefined>,
  ) => CompanionBuilder<
    S,
    Put<
      A,
      {
        members: A["members"] & Own<M, PluginMembers<S["val"]>>;
        steps: A["steps"] | "members";
      }
    >
  >;
  /** Implements a trait the Val declares. */
  implTrait: <Tr extends LoneTrait<Tr>, G, I extends Implement<Tr, G, S["val"]>>(
    trait: [keyof MembersOf<Tr> & NamesIn<A>] extends [never]
      ? Complete<Tr, G>
      : "another member already answers to one of these names",
    ...impl: Passes<Tr, G, I, Supplied<S, A>, NamesIn<A>>
  ) => CompanionBuilder<
    S,
    Put<
      A,
      {
        members: A["members"] & Unbound<MembersOf<Tr>, S["val"]>;
        traits: A["traits"] | NamesOf<Tr>;
        extra: A["extra"] | Exclude<HeldBy<I>, keyof MembersOf<Tr> | Closed<Tr>>;
        steps: A["steps"] | "members";
      }
    >
  >;
  /** Adds members that do not take the Val first. */
  implAssoc: <M extends AssocMembers>(
    fns: (
      supplied: NoInfer<Supplied<S, A>>,
    ) => Grown<NamesIn<A>, M> & LooseArity<M> & ThisType<undefined>,
  ) => CompanionBuilder<
    S,
    Put<
      A,
      {
        assoc: A["assoc"] & Own<M, AssocMembers>;
        steps: A["steps"] | "members";
      }
    >
  >;
  /**
   * Adds `Private` or `Unpatchable` to the companion. Write it once, first in the plugin. Only the
   * plugin's own steps count for this order. `use` checks the keys of `Unpatchable` and rejects
   * names the companion cannot hide; `build` checks that each hidden name is registered.
   */
  option: First<
    A["steps"],
    <X extends PluginOption = never>(
      ...none: NoOption<X, Unhidden>
    ) => CompanionBuilder<S, Put<A, { options: A["options"] | X; steps: A["steps"] | "option" }>>
  >;
  /** Applies another plugin. One that adds `Unpatchable` comes before the members. */
  use: <B extends Additions>(
    plugin: Plugin<
      StateOf<
        S["val"],
        S["payload"],
        A["sealed"],
        S["source"],
        S["args"],
        A["create"],
        Without<S[typeof DraftKey], UnpatchableKeys<A["options"]>>,
        S["key"],
        S["value"],
        S["kind"],
        S["readPayload"],
        S["readValue"],
        S["match"],
        S[typeof Tag]
      >,
      B
    > &
      NoInfer<Pluggable<B, A["steps"], NamesIn<A>, unknown, unknown, string, Unhidden>>,
  ) => CompanionBuilder<
    S,
    {
      sealed: B["sealed"];
      create: B["create"];
      seal: Or<B["seal"], A["seal"]>;
      creator: Or<B["creator"], A["creator"]>;
      members: A["members"] & B["members"];
      assoc: A["assoc"] & B["assoc"];
      traits: A["traits"] | B["traits"];
      extra: A["extra"] | B["extra"];
      // The other plugin's `option` leaves this plugin's own `option` open.
      steps: A["steps"] | Exclude<B["steps"], "option">;
      options: A["options"] | B["options"];
    }
  >;
}

// A step that failed to infer its members leaves `string`, and reports its own error.
export type Clashing<Added, Names> = string extends Added ? never : Added & Names;

// What the plugin registered, or what was there before it.
export type Or<New, Old> = [New] extends [undefined] ? Old : New;

// The options a plugin adds.
export type PluginOption = Private<string> | UnpatchablePhantom<string>;

// Whether a builder accepts a plugin, as `unknown` or the reason it does not. `Before` holds the
// steps already taken, `Names` the names a member cannot take, `Declared` the traits the type
// declares, `Seal` the result of the builder's own check on the plugin's seal, `Keys` the keys
// `Unpatchable` may list, and `Kept` the names `Private` cannot hide. `Reached` holds the steps
// whose `patch` the plugin's `Unpatchable` would have to restrict.
// `steps` is `unknown` until `B` is inferred. Any other result at that point keeps TypeScript from
// inferring the type parameter of a generic plugin.
export type Pluggable<
  B extends Additions,
  Before,
  Names,
  Declared,
  Seal,
  Keys,
  Kept,
  Reached = Before,
> = unknown extends B["steps"]
  ? unknown
  : ["implSeal" extends B["steps"] ? Exclude<Before, "option"> : never] extends [never]
    ? ["implCreate" extends B["steps"] ? Exclude<Before, "option" | "implSeal"> : never] extends [
        never,
      ]
      ? [Clashing<NamesIn<B> | B["extra"], Names>] extends [never]
        ? [B["traits"]] extends [Declared]
          ? [UnpatchableKeys<B["options"]>, HiddenBy<B["options"]> & Kept] extends [Keys, never]
            ? Seal & Unreached<B, Reached>
            : Invalid<"an option this plugin adds lists a key the type does not have, or a name that the companion cannot hide">
          : Invalid<"the type does not declare a trait this plugin implements">
        : Invalid<"a name this plugin adds is taken, or reserved by the library">
      : Invalid<"a plugin that registers `create` comes before the members, and `create` comes once">
    : Invalid<"a plugin that registers the seal comes first, and the seal comes once">;

// Whether the plugin's `Unpatchable` comes before every member, given the steps `Reached`. Apart from
// `Pluggable`, inside which this check makes each builder differ from its own declaration.
export type Unreached<B extends Additions, Reached> = [
  "members" extends Reached ? UnpatchableKeys<B["options"]> : never,
] extends [never]
  ? unknown
  : Invalid<"a plugin that adds `Unpatchable` comes before the members">;

// A registered `create` as `AnyState` holds it.
export type CreatedBy<N, V, R, Kind extends AnyState["kind"]> = [N] extends [undefined]
  ? undefined
  : N extends { readonly [NoSeal]: true }
    ? Creates<() => V>[Kind]
    : N extends (...args: infer P) => unknown
      ? Creates<(...args: P) => R>[Kind]
      : AnyFn;

// A mapped type drops a brand, but turns a branded primitive into an object of its methods.
export type Unbranded<C> = C extends string
  ? string
  : C extends number
    ? number
    : C extends boolean
      ? boolean
      : C extends bigint
        ? bigint
        : { [K in keyof C]: C[K] };

// Recursively marks a requirement's fields readonly, preserving Vals and trait `Impl`s.
type DeepReadonlyRequirement<T> = T extends AnyVal | AnyImpl | Primitive
  ? T
  : T extends readonly unknown[]
    ? { readonly [I in keyof T]: DeepReadonlyRequirement<T[I]> }
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonlyRequirement<T[K]> }
      : T;

/**
 * The state of a companion's builder at the point where a plugin is applied, for an annotation such
 * as `S["sealed"]` in the plugin. It takes the type arguments of {@link CompanionPlugin.create}:
 * `<S extends CompanionBuilderState<{ name: string }>>(b: CompanionBuilder<S>) => …`.
 *
 * To constrain more of its keys, intersect `CompanionBuilderState`. An interface extending it removes the
 * check on what the plugin seals.
 */
// A Val or an enum is assignable to `C`, and its payload to `C` without the brand. A record's
// entries fit those of `C`. Only the keys a plugin reads are constrained.
export type CompanionBuilderState<
  C extends Requirable<C> = unknown,
  Kind extends ValidKind<C> = InferKind<C>,
> = AnyState & {
  readonly kind: Kind;
} & (unknown extends C
    ? [Kind] extends ["enum"]
      ? { readonly [Tag]: { readonly key: string } }
      : unknown
    : [Kind] extends ["record"]
      ? {
          key: keyof C;
          readValue: DeepReadonlyRequirement<Exclude<C[keyof C], undefined>>;
          // Every key holds the union of the values, as in a record's payload.
          readPayload: {
            readonly [K in keyof C]: DeepReadonlyRequirement<Exclude<C[keyof C], undefined>>;
          };
        } & (C extends AnyVal ? { val: C } : unknown)
      : {
          val: C extends AnyVal | AnyImpl ? C : DeepReadonlyRequirement<C>;
          readPayload: DeepReadonlyRequirement<C extends AnyVal | AnyImpl ? Unbranded<C> : C>;
        } & ([C] extends [AnyEnum]
          ? IsWholeEnum<C> extends true
            ? { match: Match<C>; readonly [Tag]: ByTag<C> }
            : unknown
          : [Kind] extends ["enum"]
            ? { readonly [Tag]: { readonly key: string } }
            : unknown));

// The default `Kind` inferred from `C`: all kinds when `C` is `unknown`, `"enum"` for an enum,
// `"record"` for a `Val.Record` or an indexed type, and `"val"` otherwise.
type InferKind<C> = unknown extends C
  ? AnyState["kind"]
  : [C] extends [never]
    ? "val"
    : IsWholeEnum<C> extends true
      ? "enum"
      : [C] extends [Phantom<string, Collection>]
        ? "record"
        : IsIndexed<C> extends true
          ? "record"
          : "val";

// The kinds a requirement `C` can apply to. `InferKind<C>` is a member of the union so TypeScript
// accepts it as the default of `Kind extends ValidKind<C>`.
type ValidKind<C> =
  | InferKind<C>
  | (unknown extends C
      ? never
      : [C] extends [AnyVal]
        ? never
        : IsIndexed<C> extends true
          ? never
          : "enum");

// The rules of a payload, applied to what a plugin requires. `C` is read through `infer`,
// because a constraint that passes `C` itself to a conditional is circular.
export type Requirable<C> = [C] extends [infer X]
  ? unknown extends X
    ? unknown
    : [X] extends [AnyVal]
      ? Validate<X>
      : IsIndexed<X> extends true
        ? [ListedKeys<X>] extends [never]
          ? {
              [K in keyof X]-?: unknown extends RecordKey<K>
                ? RecordValue<Loose<X[K]>>
                : RecordKey<K>;
            }
          : Invalid<"a record's keys cannot be literals; declare a Val with a field for each key">
        : [Loose<X>] extends [Allowed<Loose<X>, "Payload">]
          ? unknown
          : Allowed<Loose<X>, "Payload">
  : never;

// `keyof` of `` `x${string}` & {} `` stays unresolved, so a primitive is tested first.
type IsIndexed<C> = [Extract<C, Primitive>] extends [never]
  ? true extends Indexed<keyof C>
    ? true
    : false
  : false;

// `true` where a key is `string` or a pattern. The `number` of an array or a `string` does not count.
type Indexed<K> = K extends string
  ? Record<never, never> extends Record<K, never>
    ? true
    : never
  : never;

// `T` without the parts a payload cannot declare and a requirement can: `unknown`, an index
// signature of `unknown`, and an `Impl`. A Val satisfies each, and none hides a value.
type Loose<T> = unknown extends T
  ? {}
  : T extends AnyVal
    ? T
    : T extends Primitive
      ? T extends AnyImpl
        ? {}
        : T
      : T extends readonly unknown[]
        ? { [I in keyof T]: Loose<T[I]> }
        : T extends AnyFn | AnyTrait
          ? T
          : T extends object
            ? {
                [
                  K in keyof T as unknown extends T[K]
                    ? Record<never, never> extends Record<K, never>
                      ? never
                      : K
                    : K
                ]: Loose<T[K]>;
              }
            : T;

/**
 * The type of a plugin, with the type arguments of {@link CompanionPlugin.create}. Write it after
 * `satisfies`, or as the constraint of a type parameter:
 *
 * ```ts
 * const greets = ((b) =>
 *   b.impl(() => ({ greet: (self) => `Hi, ${self.name}` }))) satisfies CompanionPlugin<{
 *   name: string;
 * }>;
 * ```
 *
 * `.use` rejects a variable annotated with it, because the annotation drops what the plugin adds.
 */
type CompanionPlugin<
  C extends Requirable<C> = unknown,
  Kind extends ValidKind<C> = InferKind<C>,
> = <S extends CompanionBuilderState<C, Kind>>(builder: CompanionBuilder<S>) => Plugged<unknown>;

export { CompanionPlugin };

/**
 * Creates a plugin, which `.use` applies to a companion:
 *
 * ```ts
 * const greets = CompanionPlugin.create<{ name: string }>()((b) =>
 *   b.impl(() => ({ greet: (self) => `Hi, ${self.name}` })),
 * );
 *
 * const User = Val.companion<User>().use(greets).build();
 * ```
 *
 * The first type argument is what the Val must be assignable to: a primitive, fields, a record's
 * entries, an enum, or the `Impl` of a trait. The second defaults from the first: every kind when
 * omitted, `"enum"` for an enum, `"record"` for a record or index signature, and `"val"` otherwise.
 */
// `F` is the function as written, generic over `S`, so what it registers depends on the companion
// it is applied to.
export const create =
  <C extends Requirable<C> = unknown, Kind extends ValidKind<C> = InferKind<C>>() =>
  <F extends CompanionPlugin<C, Kind>>(plugin: F): F =>
    plugin;
