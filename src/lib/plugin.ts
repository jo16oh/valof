import type { Arity, Dual, LooseArity } from "./dual/index.ts";
import type { Added, NoSeal } from "./keys.ts";
import type { LoneTrait, MembersOf, NamesOf, Implement, Unbound } from "./trait.ts";
import type {
  AnyEntries,
  AnyFn,
  CheckedCreate,
  CheckedReturn,
  Complete,
  Drafts,
  EmptyField,
  Grown,
  Invalid,
  NonFn,
  Passes,
  Same,
  Sync,
  Unsealed,
} from "./val.ts";

/**
 * What a builder's steps have set up so far, which a plugin is generic over:
 *
 * ```ts
 * const checked = <S extends Val.BuilderState>(b: Val.Steps<S>) =>
 *   b.implSeal((value, seal) => (isValid(value) ? seal(value) : undefined));
 *
 * const User = Val.companion<User>().use(checked).build();
 * ```
 *
 * Intersect it with the keys a plugin needs, as `Val.BuilderState & { val: { readonly name: string } }`.
 * Do not extend it with an interface, which removes the check on what the plugin seals. Give a key
 * under `draft` the exact type it has in the payload, because `patch` writes what the type given
 * here accepts.
 */
// A key's write type is `never`. TypeScript checks a value assigned to `S["payload"]` against the
// constraint's write type, so with a plain `unknown` key a plugin could seal any value.
export interface BuilderState {
  /** The Val, the enum or the variant the plugin is applied to. */
  get val(): unknown;
  set val(value: never);
  /** The payload `seal` takes. */
  get payload(): unknown;
  set payload(value: never);
  /** What `seal` returns. */
  get sealed(): unknown;
  set sealed(value: never);
  /** What the seal takes. A registered seal may take more than the payload. */
  get input(): unknown;
  set input(value: never);
  /** What the function passed to `implCreate` returns. */
  get source(): unknown;
  set source(value: never);
  /** The arguments of the `create` a variant has by default. A Val has none, so they are `never`. */
  get args(): readonly unknown[];
  set args(value: never);
  /** The registered `create`, or a variant's default one. `undefined` where there is neither. */
  get create(): unknown;
  set create(value: never);
  /** The draft a `patch` recipe takes, without the `Unpatchable` keys, or `undefined`. */
  get draft(): unknown;
  set draft(value: never);
  /** A record's key. */
  get key(): unknown;
  set key(value: never);
  /** A record's value. */
  get value(): unknown;
  set value(value: never);
  /**
   * `"val"` for a Val or a variant. The functions a step passes depend on it. A record's step
   * passes no `seal`, and only a `"val"`'s step passes `patch`.
   */
  readonly kind: "val" | "record" | "enum";
}

// The `BuilderState` a plugin's `S` is inferred as.
export interface StateOf<
  V,
  P,
  R,
  I,
  C,
  Args extends readonly unknown[],
  N,
  D,
  K,
  E,
  Kind extends BuilderState["kind"],
> {
  val: V;
  payload: P;
  sealed: R;
  input: I;
  source: C;
  args: Args;
  create: N;
  draft: D;
  key: K;
  value: E;
  kind: Kind;
}

export type None = Record<never, never>;

export type Step = "implSeal" | "implCreate" | "impl" | "implTrait" | "implAssoc";

// What a plugin's steps registered. `sealed`, `input` and `create` are as in `BuilderState`.
export interface Additions {
  sealed: unknown;
  input: unknown;
  create: unknown;
  seal: unknown;
  creator: unknown;
  members: unknown;
  assoc: unknown;
  raw: unknown;
  traits: unknown;
  steps: unknown;
}

// The `fromRaw` that `schema` registers.
export interface FromRaw<I, R> {
  /**
   * Runs the schema and brands its output, without checking the output again. Returns what the seal
   * returns.
   */
  fromRaw: ((input: I) => R) & {
    /** The same, without copying the schema's output. */
    nocopy: (input: I) => R;
  };
}

// The `Additions` before the first step.
export interface Nothing<S extends BuilderState> {
  sealed: S["sealed"];
  input: S["input"];
  create: S["create"];
  seal: undefined;
  creator: undefined;
  members: None;
  assoc: None;
  // Apart from `assoc`, because `fromRaw` leaves the first half of the chain open, and
  // `PrivateSeal` removes it.
  raw: None;
  traits: never;
  steps: never;
}

// The names a plugin's steps took.
export type NamesIn<A extends Additions> = keyof A["members"] | keyof A["assoc"] | keyof A["raw"];

export type Put<A extends Additions, Change> = {
  [K in keyof Additions]: K extends keyof Change ? Change[K] : A[K];
};

// What a plugin returns.
export interface Plugged<A> {
  readonly [Added]: A;
}

export type Plugin<S extends BuilderState, A> = (steps: Steps<S>) => Plugged<A>;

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

export interface PatchGate<S extends BuilderState, R> {
  <F extends (draft: S["draft"]) => void>(
    recipe: F & Sync<F> & OwnDraft<F, S["draft"]>,
  ): (self: S["val"]) => R;
  <F extends (draft: S["draft"]) => void>(
    value: S["val"],
    recipe: F & Sync<F> & OwnDraft<F, S["draft"]>,
  ): R;
}

// `Drafts`, but a recipe typed with the draft itself passes first, because `Drafts` cannot compare
// a draft that is still unresolved.
export type OwnDraft<F, D> = F extends (draft: infer P) => unknown
  ? Same<P, D> extends true
    ? unknown
    : Drafts<F, D>
  : unknown;

// What the default seal takes beside the payload, by `BuilderState.kind`.
export interface Folded<S extends BuilderState> {
  val: never;
  enum: never;
  record: S["val"] | S["source"] | EmptyField;
}

export type NoArguments<X extends readonly unknown[]> = [X] extends [readonly []]
  ? unknown
  : Invalid<"`.implCreate.noseal` takes a function with no arguments">;

// What a step's function receives, by `BuilderState.kind`.
export interface Gates<S extends BuilderState, R, I> {
  val: {
    // The Val is assignable to its payload, which TypeScript cannot tell while both are unresolved.
    seal: Copying<(value: S["payload"] | S["val"] | I) => R>;
    patch: PatchGate<S, R>;
  };
  enum: { seal: (value: S["payload"] | S["val"] | I) => R };
  record: {
    fromEntries: (entries: S["source"] | AnyEntries<I>) => R;
    set: Dual<(record: S["val"], key: S["key"], value: S["value"]) => R, S["val"]>;
    delete: Dual<(record: S["val"], key: S["key"]) => R, S["val"]>;
    has: Dual<(record: S["val"], key: S["key"]) => boolean, S["val"]>;
    keys: (record: S["val"]) => readonly S["key"][];
    values: (record: S["val"]) => readonly S["value"][];
    entries: (record: S["val"]) => readonly (readonly [S["key"], S["value"]])[];
  };
}

export type Supplied<S extends BuilderState, A extends Additions> = Gates<
  S,
  A["sealed"],
  A["input"]
>[S["kind"]] & { create: A["create"] };

/**
 * The steps a plugin takes, each as on the builder. A plugin calls the ones it needs and returns the
 * result. See {@link BuilderState}.
 */
// No conditional type here reads `S`. A plugin is written before `S` is known, and TypeScript
// leaves such a type unresolved, which would hide every step behind it. What needs the Val is
// checked by `use`, where the Val is known.
export interface Steps<S extends BuilderState, A extends Additions = Nothing<S>> {
  readonly [Added]: A;
  /** Replaces the seal. It comes first. */
  implSeal: [A["steps"]] extends [never]
    ? <
        P extends readonly unknown[] = [
          value: S["payload"],
          seal: (value: S["payload"] | Folded<S>[S["kind"]]) => S["sealed"],
        ],
        R = unknown,
      >(
        seal: (...args: P) => R,
      ) => Steps<
        S,
        Put<
          A,
          {
            sealed: R;
            input: P[0];
            create: Creates<(...args: S["args"]) => R>[S["kind"]];
            seal: (...args: P) => R;
            steps: "implSeal";
          }
        >
      >
    : Invalid<"`implSeal` is the first step, and comes once">;
  /** Registers a function that creates a payload, as `create`. */
  implCreate: [Exclude<A["steps"], "implSeal">] extends [never]
    ? {
        // Two signatures, for the reason given at `Val`'s `implCreate`.
        <G extends (...args: never[]) => S["source"]>(
          create: CheckedCreate<S["source"], G>,
        ): Steps<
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
        ): Steps<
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
        noseal: <X extends readonly unknown[], P extends S["source"]>(
          create: ((...args: X) => P) & NoInfer<NoArguments<X>>,
        ) => Steps<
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
  /** Adds members that take the Val first. The companion's own `impl` stays available. */
  // oxlint-disable-next-line no-explicit-any -- as in `CompanionMembers`
  impl: <M extends { [key: string]: ((value: S["val"], ...rest: any[]) => unknown) | NonFn }>(
    fns: (
      supplied: NoInfer<Supplied<S, A>>,
    ) => Grown<NamesIn<A>, M> & Arity<M> & ThisType<undefined>,
  ) => Steps<S, Put<A, { members: A["members"] & M; steps: A["steps"] | "impl" }>>;
  /** Implements a trait the Val declares. */
  implTrait: <Tr extends LoneTrait<Tr>, G, I extends Implement<Tr, G, S["val"]>>(
    trait: [keyof MembersOf<Tr> & NamesIn<A>] extends [never]
      ? Complete<Tr, G>
      : "another member already answers to one of these names",
    ...impl: Passes<Tr, G, I, Supplied<S, A>>
  ) => Steps<
    S,
    Put<
      A,
      {
        members: A["members"] & Unbound<MembersOf<Tr>, S["val"]>;
        traits: A["traits"] | NamesOf<Tr>;
        steps: A["steps"] | "implTrait";
      }
    >
  >;
  /** Adds members that do not take the Val first. */
  implAssoc: <M extends Record<string, unknown>>(
    fns: (
      supplied: NoInfer<Supplied<S, A>>,
    ) => Grown<NamesIn<A>, M> & LooseArity<M> & ThisType<undefined>,
  ) => Steps<S, Put<A, { assoc: A["assoc"] & M; steps: A["steps"] | "implAssoc" }>>;
  /** Applies another plugin. */
  use: <B extends Additions>(
    plugin: Plugin<
      StateOf<
        S["val"],
        S["payload"],
        A["sealed"],
        A["input"],
        S["source"],
        S["args"],
        A["create"],
        S["draft"],
        S["key"],
        S["value"],
        S["kind"]
      >,
      B
    > &
      NoInfer<Pluggable<B, A["steps"], NamesIn<A>, unknown, unknown>>,
  ) => Steps<
    S,
    {
      sealed: B["sealed"];
      input: B["input"];
      create: B["create"];
      seal: Or<B["seal"], A["seal"]>;
      creator: Or<B["creator"], A["creator"]>;
      members: A["members"] & B["members"];
      assoc: A["assoc"] & B["assoc"];
      raw: A["raw"] & B["raw"];
      traits: A["traits"] | B["traits"];
      steps: A["steps"] | B["steps"];
    }
  >;
}

// A step that failed to infer its members leaves `string`, and reports its own error.
export type Clashing<Added, Names> = string extends Added ? never : Added & Names;

// What the plugin registered, or what was there before it.
export type Or<New, Old> = [New] extends [undefined] ? Old : New;

// Whether a builder accepts a plugin, as `unknown` or the reason it does not. `Before` holds the
// steps already taken, `Names` the names a member cannot take, `Declared` the traits the type
// declares, and `Seal` the result of the builder's own check on the plugin's seal.
// `steps` is `unknown` until `B` is inferred. Any other result at that point keeps TypeScript from
// inferring the type parameter of a generic plugin.
export type Pluggable<
  B extends Additions,
  Before,
  Names,
  Declared,
  Seal,
> = unknown extends B["steps"]
  ? unknown
  : ["implSeal" extends B["steps"] ? Before : never] extends [never]
    ? ["implCreate" extends B["steps"] ? Exclude<Before, "implSeal"> : never] extends [never]
      ? [Clashing<NamesIn<B>, Names>] extends [never]
        ? [B["traits"]] extends [Declared]
          ? Seal
          : Invalid<"the type does not declare a trait this plugin implements">
        : Invalid<"a name this plugin adds is taken, or reserved by the library">
      : Invalid<"a plugin that registers `create` comes before the members, and `create` comes once">
    : Invalid<"a plugin that registers the seal comes first, and the seal comes once">;

// The steps a builder records for a plugin. `impl` is recorded as `implAssoc`, which ends the first
// half of the chain and leaves `impl` available.
export type StepsOf<B extends Additions> =
  | Extract<B["steps"], Exclude<Step, "impl">>
  | ("impl" extends B["steps"] ? "implAssoc" : never);

// What a function takes, or `P` where none is registered.
export type InputOf<F, P> = F extends (value: infer I, ...rest: never[]) => unknown ? I : P;

// A registered `create` as `BuilderState` holds it.
export type CreatedBy<N, V, R, Kind extends BuilderState["kind"]> = [N] extends [undefined]
  ? undefined
  : N extends { readonly [NoSeal]: true }
    ? Creates<() => V>[Kind]
    : N extends (...args: infer P) => unknown
      ? Creates<(...args: P) => R>[Kind]
      : AnyFn;
