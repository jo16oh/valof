import type { AnyVal, SeedOf } from "../../val.ts";
import type { Invalid } from "./invalid.ts";
import type { mismatched } from "./mismatched.ts";

type SealImpl<V extends AnyVal> = (value: SeedOf<V>, sealed: () => V) => unknown;

/**
 * The seal must take the payload and return synchronously. {@link OfPayload} rejects a parameter
 * wider than the payload.
 *
 * Resolves to `unknown` where the seal passes, because `implSeal` intersects this with the seal's
 * own type.
 */
export type CheckedSeal<V extends AnyVal, A extends readonly unknown[], R> =
  ((...args: A) => R) extends SealImpl<V>
    ? Synchronous<R, OfPayload<A, SeedOf<V>>>
    : // Not `SealImpl<V>`. An overload with one fitting signature is assignable to it, and so is
      // a seal whose second parameter has only optional keys.
      (
        value: SeedOf<V>,
        sealed: () => V,
      ) => Invalid<"a seal is one function taking the read-only payload, and the default seal alone after it">;

/**
 * `unknown`, or the message for a seal whose first parameter is not the read-only payload `S`. A
 * wider parameter could read a key the payload lacks, and a variable that fits the payload can hide
 * any value there. Through a writable one, the seal could change the caller's object.
 */
export type OfPayload<A extends readonly unknown[], S> = [A] extends [readonly []]
  ? unknown
  : [A[0], mismatched<A[0], S>] extends [S, never]
    ? unknown
    : Invalid<"a seal's parameter is the read-only payload; remove its annotation, or write `SeedOf<V>`">;

export type Synchronous<R, Checked> =
  // `any` is exempt. It matches a promise as it matches everything, so it shows nothing.
  0 extends 1 & R
    ? Checked
    : [Extract<R, PromiseLike<unknown>>] extends [never]
      ? Checked
      : Invalid<"a seal is synchronous; await before sealing">;
