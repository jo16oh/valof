import type { Arity, Duals, Looses } from "../../dual/index.ts";
import type {
  AnyTrait,
  Closed,
  FinalsOf,
  LoneTrait,
  MembersOf,
  NamesOf,
  TraitCompanion,
  TraitsOf,
} from "../../trait.ts";
import type { Invalid } from "./invalid.ts";

/**
 * What `.impl` accepts once a name is taken: anything but a name a trait already uses, its shared
 * members included, or one an earlier step registered. Shadowing a trait's member would make
 * `User.greet(u)` and `Greetable.greet(u)` disagree.
 *
 * The check is placed on the parameter rather than the constraint. In the constraint the inferred
 * `M & T` stops satisfying `CompanionMembers`, and `equals` breaks with it.
 */
export type Grown<Taken, M> = M & {
  [K in keyof M]: K extends Taken ? Invalid<"this name is already taken"> : unknown;
};

// The names under which `M` may hold a member. Distributes, because `keyof` a union keeps only the
// names that all of its types have.
export type HeldBy<M> = M extends unknown ? keyof M : never;

// Rejects a member under a name in `Taken`. `Grown` maps over the members instead, because the
// constraint of `impl` has an index signature, which matches every name in `Taken`.
type Untaken<I, Taken> = {
  [K in HeldBy<I> & Taken]: Invalid<"this name is already taken">;
};

// The members `M` that a step registers, and none where the step returned `{}`. TypeScript infers
// nothing from `{}` and falls back to the constraint `C`, whose index signature takes every name.
export type Own<M, C> = string extends keyof M ? (C extends M ? Record<never, never> : M) : M;

/**
 * What `implTrait` accepts for `Tr`, or the `Invalid` message saying why this type cannot implement
 * it.
 *
 * The checks are placed on a parameter. In the return type they would fail only where the companion
 * is assigned, which is a line away from the call and reads as something else.
 *
 * The shape is not among them: a Val whose payload contradicts a trait it declares is rejected
 * where it is declared, so it never reaches a companion. See `Val`.
 *
 * `Tr` infers only through a branch that names it structurally, as `TraitCompanion<Tr, G>` does.
 * Members passed in the companion's place leave `Tr` at its constraint, where `NamesOf<Tr>` is
 * `string`. The first branch catches that before the rest read a name that is not there.
 *
 * `V` is unconstrained so an enum's variant can name it. Intersected with `AnyVal` to meet a
 * constraint, a variant reads its payload off the wrong phantom, and the payload check passes.
 */
export type Takes<V, Tr extends AnyTrait, T, Ok> =
  string extends NamesOf<Tr>
    ? "pass the trait's companion, then the members it leaves open"
    : [NamesOf<Tr>] extends [TraitsOf<V>]
      ? [keyof MembersOf<Tr> & keyof T] extends [never]
        ? Ok
        : "another member already answers to one of these names"
      : "the type does not declare this trait";

/** What the companion form takes once the trait itself has answered for every `Final`. */
export type Complete<Tr extends LoneTrait<Tr>, G> = [Exclude<FinalsOf<Tr>, keyof G>] extends [never]
  ? TraitCompanion<Tr, G>
  : "this trait's companion has not implemented every member declared Final";

/**
 * The second argument, absent where the trait answered for every member itself. Optional where `Tr`
 * was not inferred, so a call passing the function alone reports {@link Takes}'s message rather
 * than a missing argument.
 */
// `Taken` holds the names of the members the companion has. The names in `Closed` are left out,
// because `Implement` rejects them.
export type Passes<Tr extends AnyTrait, G, I, S, Taken> =
  string extends NamesOf<Tr>
    ? [impl?: unknown]
    : [keyof Omit<MembersOf<Tr>, keyof G>] extends [never]
      ? [impl?: Implementing<Tr, I, S, Taken>]
      : [impl: Implementing<Tr, I, S, Taken>];

type Implementing<Tr extends AnyTrait, I, S, Taken> = (
  // `NoInfer` for the type cost: see `Supplied`.
  supplied: NoInfer<S>,
) => I &
  // Before `Untaken`, because TypeScript reports the first part that fails. For an index signature,
  // `Untaken` would report the names it matches as missing.
  Arity<I, Closed<Tr>> &
  Untaken<I, Exclude<Taken, Closed<Tr>>> &
  ThisType<undefined>;

/**
 * The members the steps registered, as the companion holds them and as a later step's function
 * receives them.
 */
export type Prior<V, M, A> = Duals<M, V> & Looses<A>;

/** The steps a companion has taken. `"members"` stands for every step of the chain's second half. */
export type Taken = "option" | "implSeal" | "implCreate" | "members";

// `option`, or why it is rejected once the steps `D` are taken, `option` included. Where it could
// follow a step whose function received `patch`, `Unpatchable` would not restrict that `patch`.
export type First<D, Step> = [D] extends [never]
  ? Step
  : Invalid<"write `.option` once, before the steps it restricts">;
