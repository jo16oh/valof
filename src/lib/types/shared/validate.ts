import type { AnyEnum, NameOf } from "../../enum.ts";
import type { AnyImpl } from "../../trait.ts";
import type {
  AnyFn,
  AnyVal,
  Collection,
  Declared,
  Phantom,
  Primitive,
  Rec,
  RecordOf,
} from "../../val.ts";
import type { Collides, OptionalKeys } from "./collides.ts";
import type { Code, Invalid, Refused } from "./invalid.ts";
import type { IsRec, kindOf } from "./kind.ts";
import type { RecordValue } from "./record.ts";
import type { Tagged } from "./tagged.ts";
import type { IsUnion } from "./union.ts";

// The messages that several checks give.
type RootNull = "a top-level payload cannot include null; null cannot carry a Val brand";

export type Intersected =
  "a primitive cannot be intersected with an object type; write the plain type";

type Unfillable = "no value fits a Val holding an object intersected with a primitive";

type SharedField = "only null and undefined can share a field with a Val; declare an Enum";

export type MisplacedTag = "write `Tag` in an enum's third type argument";

type Collision = "a union cannot hold objects `equals` cannot tell apart; declare an Enum of them";

// Resolves an allowed payload to `T` itself, which `Payload` relies on. `Owner` is what the payload
// is declared for, read at the root alone.
export type Validate<T, Root extends boolean = true, Owner extends "Val" | "Payload" = "Val"> =
  // Arrays and objects are read before the table, because each index into it adds instantiation
  // depth. With the two in the table, a chain of eight Vals, each holding the next in an array of
  // objects and declared before it, gives TS2589. With objects before arrays, a call to `patch` or
  // `match` gives TS2589 too.
  [kindOf<T>] extends ["array"]
    ? ValidateArray<T>
    : [kindOf<T>] extends ["object"]
      ? ValidateObject<T, Root>
      : IsUnion<kindOf<T>> extends true
        ? ValidateMixed<T, Root>
        : ByKind<T, Root, Owner>[kindOf<T>];

// One verdict per kind, for a `T` whose members are all of that kind.
type ByKind<T, Root extends boolean, Owner extends "Val" | "Payload"> = {
  // Below the root, this is a field. `any` satisfies every type but `never`, so the verdict rejects
  // it without a message. The declaration names the field, through `AnyKeys`.
  any: Root extends true ? Invalid<"a payload cannot be `any`; write its type"> : never;
  never: T;
  unknown: Invalid<"`unknown` is not a plain value; write the type">;
  rec: OneType<T, Alone<T, keyof Rec<unknown>, "`Rec`">>;
  // A record's payload does not list its keys.
  val: OneType<T, [Declared<T>] extends [Collection] ? T : Alone<T, keyof Declared<T>, "Val">>;
  // Only `Val.Record` declares the payload of a record, at its root.
  // Each entry passes the seal as a typed `[key, value]`, so no value hides in it.
  collection: T extends RecordOf<string, infer E>
    ? [RecordValue<E>] extends [Invalid<string>]
      ? RecordValue<E>
      : T
    : T;
  // A field typed `Impl` holds any Val implementing the trait, so `equals` cannot tell which
  // Val it holds.
  impl: Root extends true
    ? Invalid<"a payload cannot be an `Impl`; write its fields, and declare the trait instead">
    : Invalid<"a field cannot hold an `Impl`; declare an Enum of the types it may hold">;
  trait: Root extends true
    ? Invalid<`a payload cannot declare a trait${Owner extends "Val" ? "; pass it as Val's third type argument" : ""}`>
    : Invalid<"a field cannot hold a trait; declare an Enum of the types it may hold">;
  invalid: [T] extends [Invalid<infer M>] ? Refused<M> : never;
  refused: [T] extends [Refused<infer M>] ? Invalid<M> : never;
  primitive: [Root, null] extends [true, T] ? Invalid<RootNull> : T;
  tagged: Invalid<Intersected>;
  // Never read, because `Validate` checks these two kinds before the table.
  array: never;
  object: never;
  tag: Invalid<MisplacedTag>;
  function: Invalid<"functions are not allowed">;
  other: Invalid<"not a plain value">;
};

// Vals of different types with the same fields hold the same payload, so `equals` and a JSON
// round trip cannot distinguish them. A Val with a boolean payload is a union of two types with
// one brand, and an enum a union of variants with one name, so the check compares brands, or enum
// names. `IsRec` reads a `Rec` by its keys, so the check compares the `Rec`s themselves.
type OneType<T, Then> =
  IsUnion<Kinds<T>> extends true
    ? Invalid<SharedField>
    : [T] extends [Primitive]
      ? // A Val holding a primitive extends `Primitive` too, and a value fits it.
        [Declared<T>] extends [Primitive]
        ? [Tagged<T>] extends [never]
          ? T
          : Invalid<Intersected>
        : Invalid<Unfillable>
      : Then;

// `PayloadOf` reads a Val by its payload, and drops a key the object type adds. A function type
// adds no key, so it is checked separately.
type Alone<T, Keys, Name extends string> = [
  Exclude<keyof T, Keys>,
  [T] extends [AnyFn] ? T : never,
] extends [never, never]
  ? T
  : Invalid<`a ${Name} cannot be intersected with an object type; write the ${Name} alone`>;

// What tells the types in a union apart: an enum's name, a Val's brand, or a `Rec` itself.
type Kinds<T> = T extends AnyEnum
  ? EnumName<NameOf<T>>
  : T extends Phantom<infer B, unknown>
    ? ValBrand<B>
    : T;

// Labelled by kind, since a Val may take an enum's name as its brand.
type EnumName<K> = { readonly enum: K };

type ValBrand<B> = { readonly val: B };

// A union of several kinds. `string & {}` extends `object` too, so a union with a primitive in it
// does not go to `Clash`.
type ValidateMixed<T, Root extends boolean> = [Root, null] extends [true, T]
  ? Invalid<RootNull>
  : // A Val implementing a trait extends its `Impl`, so the two together are reported as the `Impl`.
    [T] extends [AnyImpl]
    ? ByKind<T, Root, "Val">["impl"]
    : // A union of a plain array and an array intersected with a trait passes, by
      // design (notes §9).
      [T] extends [ReadonlyArray<unknown>]
      ? ValidateArray<T>
      : [T, Extract<kindOf<T>, "primitive" | "tagged">] extends [object, never]
        ? Clash<T>
        : [Tagged<T>] extends [never]
          ? Beside<T, Root>
          : Invalid<Intersected>;

// Arrays are replaced whole, so a union of them passes unless their elements together break
// a rule about Vals, or one is `any`.
type ValidateArray<T> = [
  // Read from the whole union, because `any[]` satisfies the verdict of a `string[]` beside it.
  0 extends 1 & T[number & keyof T]
    ? Invalid<"an element is `any`; write its type">
    : IsUnion<T> extends true
      ? [Extract<T, AnyVal>] extends [never]
        ? Extract<Validate<T[number & keyof T], false>, Invalid<SharedField> | Invalid<Collision>>
        : Invalid<SharedField>
      : never,
] extends [infer M]
  ? [M] extends [never]
    ? number extends T["length" & keyof T]
      ? { [I in keyof T]: Validate<T[I], false> }
      : {
          // `Required<T>` tells an optional element from one typed `undefined`, since only the
          // optional one loses its `undefined`. JSON writes `undefined` in an array as `null`.
          [I in keyof T]: undefined extends Required<T>[I]
            ? Invalid<"a tuple element cannot be undefined; use null">
            : undefined extends T[I]
              ? Invalid<"a tuple element cannot be optional; declare a union of tuples">
              : Validate<T[I], false>;
        }
    : M
  : never;

type ValidateObject<T, Root extends boolean> =
  IsUnion<T> extends true
    ? Clash<T>
    : // `keyof` a string index signature is `string | number`.
      [Exclude<keyof T, string | (string extends keyof T ? number : never)>] extends [never]
      ? Root extends true
        ? ValidateFields<T>
        : Fitting<T, ValidateFields<T>>
      : // A `Date` or a `Map` has symbol keys too, and its methods say more about it.
        [MethodKeys<T>] extends [never]
        ? Invalid<"keys must be strings; a number or symbol key does not survive a JSON round trip">
        : Invalid<"not a plain value">;

/**
 * Checks a field that holds `null` or a primitive beside one other kind, which `patch` replaces
 * whole. The root rejects it.
 */
// A Val stands beside `null` alone: JSON cannot tell it from a value its payload could be.
type Beside<
  T,
  Root,
  P = Extract<Exclude<T, AnyVal>, Primitive>,
  O = Exclude<T, AnyVal | P | undefined> | Extract<T, AnyVal>,
> = [Root, P, O] extends
  | [true, unknown, unknown]
  | [boolean, never, unknown]
  | [boolean, unknown, never]
  ? Invalid<"not a plain value">
  : [Exclude<P, null>] extends [never]
    ? P | Validate<O, false>
    : [Extract<kindOf<O>, "val" | "rec">] extends [never]
      ? P | Validate<O, false>
      : Invalid<SharedField>;

/**
 * Each broken constituent's message, else the Enum message where two objects hold a value in
 * common, else the `patch` message.
 */
type Clash<T, E = T extends unknown ? Validate<T, false> : never> = [
  Extract<kindOf<T>, "val" | "rec">,
] extends [never]
  ? [Extract<E, Invalid<string>>] extends [never]
    ? true extends Collides<Exclude<T, ReadonlyArray<unknown>>>
      ? Invalid<Collision>
      : Invalid<"an object payload cannot be a union; patch sets one field at a time, so it cannot switch variants">
    : Extract<E, Invalid<string>>
  : Invalid<SharedField>;

// oxlint-disable-next-line no-unsafe-function-type
type MethodKeys<T> = { [K in keyof T]-?: T[K] extends Function ? K : never }[keyof T];

/**
 * The keys typed `any`. `ValidateFields` already rejects a listed one, and this lets the message name
 * it. An index signature is rejected only through this.
 */
export type AnyKeys<T> = {
  [K in keyof T]-?: 0 extends 1 & T[K] ? K : never;
}[keyof T];

/**
 * `Then`, or the message naming a field typed `any`. At the root only {@link Allowed} reads it.
 * `Payload` resolves to `Validate`, where reading a field resolves a {@link Rec} to the Val
 * still being declared.
 */
type Fitting<T, Then> = [AnyKeys<T>] extends [never] ? Then : Invalid<AnyField<T>>;

export type AnyField<T> = `${Code<AnyKeys<T> & string>} is \`any\`; write its type`;

/**
 * The check {@link Validate} applies to each entry of an object. {@link Allowed} uses it, so the
 * type error names the field that breaks a rule.
 */
type ValidateFields<T> = {
  // An index signature satisfies `Record<never, never> extends Pick<T, K>`, so `OptionalKeys`
  // counts it as optional, and it is checked first.
  // `{}` fits a record only when its key is not a literal: `string`, a pattern or a branded string.
  // Such a record claims a value under keys it never lists, and a variable whose type lists fewer
  // can hold anything there.
  // An array's elements map under `number`.
  // `-?` keeps an optional key's `Invalid` required: without `exactOptionalPropertyTypes`, an
  // optional `Invalid` takes `undefined`, and `{ a?: undefined }` would fit it.
  [K in keyof T]-?: K extends number
    ? Validate<T[K], false>
    : // `never` rather than `unknown`: `{}` has a `toString`, which a field may be named too.
      Record<never, never> extends Record<K, never>
      ? Invalid<"a record keyed by any string can hide entries; declare a `Val.Record`">
      : // A variable typed without the key can hide any value there, so every key is required.
        K extends OptionalKeys<T>
        ? Invalid<"a key cannot be optional; write `k: T | undefined`">
        : unknown extends T[K]
          ? Validate<T[K], false>
          : Validate<Exclude<T[K], undefined>, false> | Extract<T[K], undefined>;
};

/**
 * What `Val` and `Payload` constrain the payload with. A constraint that is
 * `Validate<T>` itself is circular (TS2313). One that reads its result in a conditional is not.
 */
export type Allowed<T, Owner extends "Val" | "Payload"> = [T] extends [infer X]
  ? [X] extends [AnyVal]
    ? // Passed whole to `Val`, a Val's brand collides with the outer one, so the outer Val resolves
      // to `never`.
      Invalid<`a Val cannot be used as ${Owner extends "Val" ? "another Val's" : "a Payload's"} type. Define common shape using \`Payload<T>\`, and use it in Val's declaration.`>
    : IsRec<X> extends true
      ? Invalid<"a payload cannot be a `Rec`; write its fields, and use `Rec` in one of them">
      : [Validate<X, true, Owner>] extends [Invalid<infer M>]
        ? Invalid<M>
        : // A `Payload` rejected at its top level resolves to an `Invalid`, which an `Invalid`
          // constraint accepts.
          [Validate<X, true, Owner>] extends [Refused<infer M>]
          ? Refused<M>
          : // `IsRecord` is false for an index signature, whose `any` only `Fitting` reports.
            true extends IsRecord<X> | (string extends keyof X ? true : false)
            ? Fitting<X, ValidateFields<X>>
            : // Mapping over `string & {}` checks the methods of `string` as fields.
              [X] extends [Primitive]
              ? unknown
              : ValidateFields<X>
  : never;

/** The payload, or the annotated version of it when it breaks the allowed-type rules. */
export type Checked<T> = [T] extends [Validate<T>] ? T : Validate<T>;

/** Reads the keys alone: a field may reference the Val being declared, see {@link Rec}. */
export type IsRecord<T> = [T] extends [Primitive] ? false : number extends keyof T ? false : true;
