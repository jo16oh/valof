import type { AnyTrait, BrandsOf, FieldsOf, ShapeOf, Undone } from "../../trait.ts";
import type { Collection, CollectionNames, Primitive } from "../../val.ts";
import type { DeepReadonly } from "./deep-readonly.ts";
import type { Code, Invalid } from "./invalid.ts";
import type { UnionToIntersection } from "./union.ts";
import type { Checked, IsRecord, Validate } from "./validate.ts";

/**
 * `true` for a payload the rules allow that holds what the declared traits require, and the reason
 * otherwise. Every gate takes an `AnyVal`, which carries `Verdict<true>`, so a broken
 * declaration fails where the type is used.
 */
// The check lives in a private field's type. That position is not read while a type alias
// resolves, which is what lets a payload reference the Val it belongs to: comparing the payload
// against its validated form reads its properties, and that is the circularity `Rec` cannot
// break on its own.
//
// `T extends Validate<T>` is the natural spelling. On a type alias that is TS2313 "circular
// constraint", hence the conditional.
//
// `any` satisfies every constraint and every branch below, so it is read first.
export type Verdicted<T, Tr extends AnyTrait> = 0 extends 1 & T
  ? Invalid<"a payload cannot be `any`; write its type">
  : Checks<T, Tr>;

type Checks<T, Tr extends AnyTrait> = [T] extends [Validate<T>]
  ? Fits<T, Tr> extends true
    ? true
    : Invalid<Extract<Fits<T, Tr>, string>>
  : Validate<T>;

/** The declared payload, with the fields the traits require when it is a record. */
export type Holding<T, Tr extends AnyTrait> = [Tr] extends [never]
  ? T
  : [T] extends [Collection]
    ? T
    : IsRecord<T> extends true
      ? // A payload that redeclares a trait's field is rejected. Here the payload's declaration of the field replaces the trait's, because the two would resolve each other where both hold a `Rec`.
        [keyof T & keyof FieldsOf<Tr>] extends [never]
        ? T & FieldsOf<Tr>
        : T & Omit<FieldsOf<Tr>, keyof T>
      : T;

/**
 * Whether the declared payload agrees with its traits, or the sentence saying why not.
 *
 * A union of traits is caught here, before its shape is read.
 */
export type Fits<T, Tr extends AnyTrait> = [Tr] extends [never]
  ? true
  : [Tr] extends [UnionToIntersection<Tr>]
    ? [Overlap<BrandsOf<Tr>>] extends [never]
      ? Agrees<T, Tr>
      : `two traits declare a member named ${Code<Overlap<BrandsOf<Tr>> & string>}`
    : "declare several traits with `&`, not `|`";

// As a constraint, so the type argument reports it. Read through `infer`, as a name's constraint is:
// passing `Tr` itself to a conditional in its own constraint is circular (TS2313).
export type DeclarableTraits<Tr, T> = [Tr] extends [infer R extends AnyTrait]
  ? Fits<T, R> extends true
    ? unknown
    : Invalid<Extract<Fits<T, R>, string>>
  : unknown;

/** Whether the payload holds what the traits' shape requires. */
type Agrees<T, Tr extends AnyTrait> =
  IsRecord<T> extends false
    ? DeepReadonly<Checked<T>> extends ShapeOf<Tr>
      ? true
      : "the payload does not hold what the trait requires"
    : // A shape that is a primitive, even in part, has no field for a record to disagree with.
      [ShapeOf<Tr>] extends [Primitive]
      ? "the payload does not hold what the trait requires"
      : [T] extends [Collection]
        ? Keyless<Tr>
        : Redeclared<T, Tr>;

// A record's keys are not listed, so a trait's fields cannot be added to its payload.
type Keyless<Tr extends AnyTrait> = [keyof FieldsOf<Tr>] extends [never]
  ? [Undone<BrandsOf<Tr>, never> & CollectionNames] extends [never]
    ? true
    : `a record's companion has its own ${Code<Undone<BrandsOf<Tr>, never> & CollectionNames>}; rename the trait's member`
  : "a record cannot hold a trait's fields; hold the record in a field of a Val that declares the trait";

/** A member name two of the traits declare. A Val registers each name once. */
type Overlap<B> = {
  [N in keyof B]: keyof B[N] & { [O in Exclude<keyof B, N>]: keyof B[O] }[Exclude<keyof B, N>];
}[keyof B];

// Reads the keys alone, because reading a field that holds a `Rec` would resolve the Val being declared.
type Redeclared<T, Tr extends AnyTrait> = [keyof T & keyof FieldsOf<Tr>] extends [never]
  ? true
  : `a payload cannot redeclare the trait's field ${Code<(keyof T & keyof FieldsOf<Tr>) & string>}; the trait already adds it`;

/** The payload, or an empty object where the brand has nothing to attach to. */
// `null & Phantom` is `never`, and `never` satisfies every gate, so a payload the rules reject here
// would pass as a value. `any` would swallow the brand the same way. The rule that rejected it is in
// the verdict either way.
export type Grounded<T> = 0 extends 1 & T
  ? Record<never, never>
  : [T] extends [never]
    ? Record<never, never>
    : [T] extends [{}]
      ? T
      : Record<never, never>;
