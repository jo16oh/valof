import type { AnyVal, Primitive } from "../../val.ts";

/**
 * The members of `T` that intersect a primitive with an object type, such as `string & { format?:
 * "uuid" }`.
 */
export type Tagged<T> = T extends object ? TaggedObject<T> : never;

// A separate alias, because in the branch of `T extends object`, a check of `T` against a primitive
// reads `string & object`, which is `never`.
type TaggedObject<T> = T extends Primitive
  ? // A function type adds no key for `Tag` to find.
    // oxlint-disable-next-line no-unsafe-function-type
    T extends Function
    ? T
    : Tag<T>
  : never;

// The object part is the tag where it holds a key neither the primitive nor `Object` has, or
// narrows one the primitive has, as `string & { length: 5 }` does. `string & {}` does neither, so it
// reads as `string`. For a literal or a template literal type, TypeScript infers the object part as
// the whole type, so the members of `T` are compared with the primitive's too.
type Tag<T> = T extends Plain<T> & (infer X)
  ? // The members every object has, such as `constructor`, are not a tag.
    // oxlint-disable-next-line no-wrapper-object-types
    [Exclude<keyof X, keyof Plain<T> | keyof Object>] extends [never]
    ? [{ [K in keyof Plain<T>]: Plain<T>[K] }] extends [{ [K in keyof Plain<T>]: T[K] }]
      ? [X] extends [Primitive]
        ? never
        : // The brand of a Val holding a primitive is an object part the primitive does not fit.
          T extends AnyVal
          ? never
          : // An overloaded member, such as `toLocaleString`, fits a narrower one in the comparison
            // above.
            [Plain<T>] extends [X]
            ? never
            : T
      : T
    : T
  : never;

type Plain<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends bigint
      ? bigint
      : T extends boolean
        ? boolean
        : T;
