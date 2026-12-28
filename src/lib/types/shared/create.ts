import type { NoSeal } from "../../keys.ts";
import type { AnyFn } from "../../val.ts";
import type { Invalid } from "./invalid.ts";

// Checks the return of a generic function with each type parameter as its constraint.
// `G extends (...args: never[]) => S` alone misses a wrong return, because TypeScript infers each
// type parameter as `never` from the `never[]` parameters, and a return such as
// `F & { id: string }` becomes `never`, which fits any payload. Without the conditional type,
// TypeScript infers `never[]` as the parameters of a function such as `(id = "1") => …`.
export type CheckedCreate<S, G extends AnyFn> = G extends unknown
  ? G & ((...args: Parameters<G>) => S) & CheckedOverload<S, G>
  : never;

// Checks the return of the last overload, whose parameters `create` takes. TypeScript replaces type
// parameters with `any` when it compares an overloaded function, so an overload such as
// `<T>(x: T): T` fits any payload. The check is skipped where the last two signatures are the same,
// with each type parameter read as its constraint. That covers a function with one signature, which
// matches both patterns, and on which the check would stay deferred inside a generic function.
type CheckedOverload<S, G> = G extends {
  (...args: infer A): infer R;
  (...args: infer B): infer Q;
}
  ? [A, B, R, Q] extends [B, A, Q, R]
    ? unknown
    : CheckedReturn<S, Q>
  : unknown;

/** `unknown` where `create` returns the payload `S`, for {@link CheckedCreate}'s intersection. */
export type CheckedReturn<S, R> = [R] extends [S]
  ? unknown
  : Invalid<"`create` must return the payload">;

/** Marks a `create` registered by `.implCreate.noseal`. */
export type Unsealed = { readonly [NoSeal]: true };

/**
 * No arguments, so no input reaches the payload unsealed. A wrong payload is checked against
 * `() => S`, so the error points at the returned value. `G` stays bare, because an intersection
 * stops TypeScript inferring it.
 */
export type Argumentless<S, G extends AnyFn> = [Parameters<G>] extends [[]]
  ? [ReturnType<G>] extends [S]
    ? G
    : () => S
  : Invalid<"`.implCreate.noseal` takes a function with no arguments">;
