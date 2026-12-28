import type { Self } from "../../trait.ts";

/** A trait's members as a Val implements them: the receiver first, as in every companion. */
export type Unbound<M, S> = {
  [K in keyof M]: M[K] extends (self: Self, ...args: infer A) => infer R
    ? (self: S, ...args: A) => R
    : never;
};

/** The same members on a `Dyn`, where the receiver is already bound. */
export type Bound<M> = {
  [K in keyof M]: M[K] extends (self: Self, ...args: infer A) => infer R
    ? (...args: A) => R
    : never;
};
