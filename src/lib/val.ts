import { createMembers, dual } from "./dual/index.ts";
import type { Arity, Dual, Duals, LooseArity, Looses } from "./dual/index.ts";
// Type-only, so nothing from enum.ts crosses at run time. The phantom stays in enum.ts, beside
// the declaration that carries it.
import type { AnyEnum, NameOf } from "./enum.ts";
import { development } from "./env.ts";
import { Shared, Traits } from "./keys.ts";
import type {
  InvalidKey,
  NoSeal,
  PhantomBrand,
  PhantomPayload,
  PhantomTypes,
  PrivateNames,
  RecKey,
  RecordKey,
  RefusedKey,
  Unbuilt,
  UnpatchableKey,
  VerdictKey,
} from "./keys.ts";
import * as Val from "./namespace/val.ts";
import type { Additions, CreatedBy, Or, Pluggable, Plugin, StateOf } from "./plugin.ts";
import type {
  AnyImpl,
  AnyTrait,
  BrandsOf,
  FieldsOf,
  FinalsOf,
  Implement,
  MembersOf,
  NamesOf,
  LoneTrait,
  ShapeOf,
  TraitBrand,
  TraitCompanion,
  TraitHost,
  DynStep,
  Build,
  MissingOf,
  Promised,
  TraitsOf,
  Unbound,
} from "./trait.ts";
import type { kindOf } from "./types/kind.ts";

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
 * Write it in a field, around the type being declared and nothing else. There `Rec<number>` erases
 * to `number`, and `Rec<Other>` to `Other`: neither is a type error, so nothing reports either one.
 */
// The type parameter is unconstrained because checking a constraint would resolve the type that is
// still being declared, which is the circularity this breaks.
export interface Rec<V> {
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
 */
export type ValRecord<
  B extends OneLiteral<B, "a Val's brand must be one string literal">,
  R extends CheckedRecord<R>,
> = UncheckedVal<B, RecordOf<keyof R & string, R[keyof R]>>;

/** The check on the record type a {@link ValRecord} is declared from. */
// Read through `infer`, because a constraint that passes `R` itself to a conditional is circular.
export type CheckedRecord<R> = [R] extends [infer X]
  ? IsUnion<X> extends true
    ? Invalid<"a record is declared from one record type, not a union">
    : // `keyof` hides a call signature, as in `{ (): void; [key: string]: number }`, and the
      // brand of a Val or a Trait.
      // oxlint-disable-next-line no-unsafe-function-type
      [X] extends [Function]
      ? Invalid<"functions are not allowed">
      : [X] extends [AnyVal | AnyTrait | AnyImpl]
        ? Invalid<"a record is declared from a record type, not a Val or a Trait">
        : HasIndexAlone<X> extends true
          ? // TypeScript has dropped the value under a key Val that holds a literal.
            unknown extends RecordKey<keyof X & string>
            ? [Narrower<X>] extends [never]
              ? RecordValue<X[keyof X]> extends Invalid<string>
                ? RecordValue<X[keyof X]>
                : // Under the keys, so the constraint compares the value, not the record, with it.
                  { [K in keyof X]: RecordValue<X[keyof X]> }
              : Invalid<"a record has one value type; give every index signature the same value type">
            : RecordKey<keyof X & string>
          : Invalid<"a record type needs an index signature with string keys, as in `{ [key: string]: V }`; for listed keys, declare a Val">
  : never;

// `keyof` hides a listed key that an index signature beside it matches, so `ListedKeys` reads those.
// A string index signature has `string | number` as its `keyof`.
type HasIndexAlone<X> = [ListedKeys<X>] extends [never]
  ? string extends keyof X
    ? true
    : [keyof X] extends [never]
      ? false
      : [keyof X] extends [string]
        ? true
        : false
  : false;

// The index signatures of `X` whose value type lacks a value that another one takes.
// The keys are read off the result, because `keyof X` leaves out a pattern that a wider one covers.
type Narrower<X> = keyof {
  [K in keyof X as [X[keyof X]] extends [X[K]] ? never : K]: 1;
};

// The keys of `X` but its index signatures. A `symbol` one stays.
export type ListedKeys<X> = keyof {
  [
    K in keyof X as K extends string
      ? Pattern<K> extends true
        ? never
        : K
      : number extends K
        ? never
        : K
  ]: 1;
};

/**
 * What a {@link ValRecord}'s key may be: `string`, a pattern such as `` `x-${string}` ``, or a Val
 * holding one. It cannot be a string intersected with an object type, or a literal. For literal
 * keys, declare a Val with a field for each.
 */
export type RecordKey<K> = [K] extends [infer X]
  ? [Tagged<X>] extends [never]
    ? false extends Patterns<X>
      ? Invalid<"a record's keys cannot be literals; declare a Val with a field for each key">
      : unknown
    : Invalid<Intersected>
  : never;

/**
 * What a {@link ValRecord}'s value may be: any payload type. `undefined` is not one, since a key
 * holding it would still be listed. Leave the key out instead.
 */
export type RecordValue<V> = [V] extends [infer X]
  ? unknown extends X
    ? Invalid<"`any` and `unknown` are not plain values; write the type">
    : undefined extends X
      ? Invalid<"a record's value cannot be undefined; leave the key out">
      : [X] extends [Validate<X, false>]
        ? unknown
        : Validate<X, false>
  : never;

/**
 * Marker surfaced in the type when a declaration violates the allowed-type rules. Its key is a
 * symbol the package does not export, so no payload a user writes has this shape.
 */
export type Invalid<Msg extends string> = { readonly [InvalidKey]: Msg };

/**
 * An {@link Invalid} found in a payload. {@link Payload} leaves an `Invalid` in place of each part
 * that breaks a rule. `Validate` maps an `Invalid` to a `Refused` and a `Refused` back to an
 * `Invalid`, so a payload wrapped in `Payload` any number of times fails with the rule's message.
 */
export type Refused<Msg extends string> = { readonly [RefusedKey]: Msg };

/** Distributes, so each constituent is compared against the whole: they differ only in a union. */
// The whole is assignable to a constituent the others are assignable to, so that constituent gives
// `false` and the results together are `boolean`: `Dollar | { amount: number }`. `true extends`
// reads any `true` among them. Two objects can each be assignable to the other, as
// `{ a: number } | { a: number; b?: string }`, so the keys are compared too.
export type IsUnion<T, U = T> = true extends (
  T extends unknown
    ? [U] extends [T]
      ? [keyof T] extends [keyof U]
        ? false
        : true
      : true
    : false
)
  ? true
  : false;

/** `true` for one string literal, and `false` for a union, `string`, a template, `any` or `never`. */
// `{}` fits a record keyed by `string` or a template, and none keyed by a literal. The values are
// `never` because `{}` has the methods every object has, as `toString`.
export type IsOneLiteral<K extends string> = true extends
  | IsUnion<K>
  | (Record<never, never> extends Record<K, never> ? true : never)
  ? false
  : true;

/**
 * `string` for one string literal, and `Msg` otherwise. As a name's constraint, it reports the name
 * where the type is declared. `any` and `never` satisfy every constraint, so the verdict reports them.
 */
// Read through `infer`: a constraint that passes `K` itself to a conditional is circular (TS2313).
export type OneLiteral<K, Msg extends string> = [K] extends [infer X extends string]
  ? IsOneLiteral<X> extends true
    ? string
    : Msg
  : Msg;

type OptionalKeys<T> = {
  [K in keyof T]-?: Record<never, never> extends Pick<T, K> ? K : never;
}[keyof T];

/**
 * Read by key, never by assignability: comparing `Rec<Tree>` against `Rec<unknown>` reads the
 * type argument, and that is the resolution `Rec` exists to defer. A string or symbol index
 * signature matches every key of its kind, so both are excluded first.
 */
export type IsRec<T> =
  // `keyof` of `` `x${string}` & {} `` stays unresolved, so `IsRec` reads a primitive's object part alone.
  [T] extends [string | number | bigint | boolean]
    ? [T] extends [Plain<T> & (infer X)]
      ? RecKeys<X>
      : false
    : RecKeys<T>;

type RecKeys<T> = string extends keyof T
  ? false
  : symbol extends keyof T
    ? false
    : keyof Rec<unknown> extends keyof T
      ? true
      : false;

// The messages that several checks give.
type RootNull = "a top-level payload cannot include null; null cannot carry a Val brand";

type Intersected = "a primitive cannot be intersected with an object type; write the plain type";

type Unfillable = "no value fits a Val holding an object intersected with a primitive";

type SharedField = "only null and undefined can share a field with a Val; declare an Enum";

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
  // `any` written as a type is outside the guarantees, so it has no message of its own.
  any: Invalid<Unfillable>;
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

// A union of several kinds. A Val holding a primitive extends `object` too, so a union whose members all
// extend `Primitive` does not go to `Clash`.
type ValidateMixed<T, Root extends boolean> = [Root, null] extends [true, T]
  ? Invalid<RootNull>
  : // A Val implementing a trait extends its `Impl`, so the two together are reported as the `Impl`.
    [T] extends [AnyImpl]
    ? ByKind<T, Root, "Val">["impl"]
    : // Known hole: a union of a plain array and an array intersected with a trait
      // passes (notes §9).
      [T] extends [ReadonlyArray<unknown>]
      ? ValidateArray<T>
      : [T, [T] extends [Primitive] ? 0 : 1] extends [object, 1]
        ? Clash<T>
        : [Tagged<T>] extends [never]
          ? Beside<T, Root>
          : Invalid<Intersected>;

// Arrays are replaced whole, so a union of them passes unless their elements together break
// a rule about Vals.
type ValidateArray<T> = [
  IsUnion<T> extends true
    ? [Extract<T, AnyVal>] extends [never]
      ? Extract<Validate<T[number & keyof T], false>, Invalid<SharedField> | Invalid<Collision>>
      : Invalid<SharedField>
    : never,
] extends [infer M]
  ? [M] extends [never]
    ? number extends T["length" & keyof T]
      ? { [I in keyof T]: Validate<T[I], false> }
      : // A `never` element satisfies whatever it is mapped to, so the tuple is rejected whole.
        true extends { [I in keyof T]: [T[I]] extends [never] ? true : false }[number & keyof T]
        ? Invalid<"no value fits a tuple element">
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
 * The members of `T` that intersect a primitive with an object type, such as `string & { format?:
 * "uuid" }`.
 */
export type Tagged<T> = T extends object ? TaggedObject<T> : never;

// A separate alias, because in the branch of `T extends object`, a check of `T` against a primitive
// reads `string & object`, which is `never`.
type TaggedObject<T> = T extends Primitive ? Tag<T> : never;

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

/** `true` where two constituents hold a value in common once each Val is read as its payload. */
type Collides<N, A = N> = N extends unknown
  ? Exclude<A, N> extends infer O
    ? O extends unknown
      ? Overlaps<Erased<O>, Erased<N>>
      : never
    : never
  : never;

// `true` where the two hold a value in common, which `equals` cannot attribute to either. An enum
// is read variant by variant. Two arrays hold one unless both are tuples, since an empty array fits
// both. Two tuples are compared by the union of their elements. Two `Rec`s count as holding one,
// and a `Rec` beside anything else as holding none, since opening one is circular for a type that
// references itself.
type Overlaps<A, B> = A extends unknown ? (B extends unknown ? Meets<A, B> : never) : never;

type Meets<A, B> = [kindOf<A> | kindOf<B>] extends ["rec"]
  ? true
  : "rec" extends kindOf<A> | kindOf<B>
    ? never
    : Opens<A, B>;

type Opens<A, B> = [A, B] extends [Primitive, Primitive]
  ? [A & B] extends [never]
    ? never
    : true
  : [A, B] extends [infer X extends ReadonlyArray<unknown>, infer Y extends ReadonlyArray<unknown>]
    ? number extends X["length"] | Y["length"]
      ? true
      : Overlaps<X[number], Y[number]>
    : [A | B] extends [object]
      ? [Lacks<A, B> | Lacks<B, A> | Apart<A, B>] extends [never]
        ? true
        : never
      : never;

// A key `A` requires and `B` lacks.
type Lacks<A, B> = Exclude<keyof A, OptionalKeys<A> | keyof B>;

// A key that both contain and at least one requires, where the two value types hold no value in common.
type Apart<A, B> = {
  [K in keyof A & keyof B]-?: [K] extends [OptionalKeys<A> & OptionalKeys<B>]
    ? never
    : true extends Overlaps<A[K], B[K]>
      ? never
      : K;
}[keyof A & keyof B];

/** Each nested Val read as its payload. */
type Erased<T> = [T] extends [AnyVal]
  ? Erased<Declared<T>>
  : [T] extends [Primitive]
    ? T
    : { [K in keyof T]: Erased<T[K]> };

// oxlint-disable-next-line no-unsafe-function-type
type MethodKeys<T> = { [K in keyof T]-?: T[K] extends Function ? K : never }[keyof T];

/** A required key typed `never`. An optional one is always absent, an index signature always empty. */
export type Unfit<T> = Exclude<
  { [K in keyof T]: string extends K ? never : [T[K]] extends [never] ? K : never }[keyof T],
  undefined
>;

/**
 * `Then`, or the message naming a field no value fits. A `never` field satisfies whatever
 * `ValidateFields` maps it to. At the root only {@link Allowed} and a variant's verdict read it.
 * {@link Payload} resolves to `Validate`, where reading a field resolves a {@link Rec} to the Val
 * still being declared.
 */
type Fitting<T, Then> = [Unfit<T>] extends [never]
  ? Then
  : Invalid<`no value fits ${Code<Unfit<T> & string>}`>;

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
 * What {@link Val} and {@link Payload} constrain the payload with. A constraint that is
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
          : IsRecord<X> extends true
            ? Fitting<X, ValidateFields<X>>
            : // Mapping over `string & {}` checks the methods of `string` as fields.
              [X] extends [Primitive]
              ? unknown
              : ValidateFields<X>
  : never;

/**
 * A {@link Rec} opens to the Val it references. `Arg` marks an argument position, where an empty
 * object is narrowed to {@link EmptyField}.
 */
export type DeepReadonly<T, Arg extends Position = false> =
  IsRec<T> extends true ? (T extends Rec<infer V> ? V : T) : DeepReadonlyValue<T, Arg>;

/** Not an argument, the payload an argument takes, or a part of that payload. */
type Position = boolean | "field";

/** The value of a {@link ValRecord}, or the payload its seal takes: an object keyed by its keys. */
type Collected<T, Inner extends Position> =
  T extends RecordOf<infer K, infer V>
    ? Inner extends false
      ? { readonly [P in K]?: DeepReadonly<V, Inner> }
      : // `?` would add `undefined` to the value.
        { readonly [P in K]: DeepReadonly<V, Inner> }
    : never;

/** A key Val as the string it holds. */
type OpenedKey<K> = K extends AnyVal ? Declared<K> & string : K;

// Distributes, because one literal is enough to reject the key. A mapped type drops a literal
// intersected with a brand, and `Record<string, 2>` fits only the empty object type left.
type Patterns<K> = K extends string
  ? Record<string, 2> extends Record<K, 1>
    ? false
    : Pattern<K>
  : never;

/** Whether no member of `K` is a literal, so that `{}` fits a `Record` keyed by it. */
type Pattern<K extends string> = {} extends Record<K, 1> ? true : false;

/** What a {@link ValRecord}'s `fromEntries` takes, and its `create` function returns: entries. */
type Gathered<T> =
  T extends RecordOf<infer K, infer V> ? Iterable<readonly [K, DeepReadonly<V, "field">]> : never;

/** Recursion stops at a nested Val, because it is already deep-readonly. */
type DeepReadonlyValue<
  T,
  Arg extends Position,
  Split = true,
  Inner extends Position = Arg extends false ? false : "field",
> = [T] extends [AnyVal]
  ? T
  : [T] extends [Primitive]
    ? T
    : // The numeric key, not `[T] extends [ReadonlyArray<unknown>]`: that reads a property named
      // after an array member, `entries` or `values`, and a `Rec` in one would resolve the type
      // still being declared. Only an array or a string payload has a numeric key.
      number extends keyof T
      ? [T] extends [object]
        ? number extends T["length" & keyof T]
          ? ReadonlyArray<DeepReadonly<T[number], Inner>>
          : { readonly [I in keyof T]: DeepReadonly<T[I], Inner> }
        : Mixed<T, Arg, Split>
      : [T] extends [Collection]
        ? Collected<T, Inner>
        : [T] extends [object]
          ? [keyof T] extends [never]
            ? Arg extends true
              ? EmptyField | AnyVal
              : Arg extends "field"
                ? EmptyField
                : Record<never, never>
            : {
                // A union stops the walk one level short, so a `Rec` beside `undefined` would never
                // open. `undefined` is split off first.
                readonly [K in keyof T]:
                  | DeepReadonly<Exclude<T[K], undefined>, Inner>
                  | Extract<T[K], undefined>;
              } & (Arg extends "field" ? NotVal : unknown)
          : [Extract<T, Primitive>] extends [never]
            ? T
            : Mixed<T, Arg, Split>;

/**
 * `null` or a primitive beside one other kind, which only a field can hold. The rest is not split
 * again, because comparing it over a type parameter never ends (TS2321).
 */
type Mixed<T, Arg extends Position, Split> = Split extends true ? MixedSplit<T, Arg> : T;

type MixedSplit<T, Arg extends Position> =
  | Extract<T, Primitive>
  | (IsRec<Exclude<T, Primitive>> extends true
      ? Exclude<T, Primitive> extends Rec<infer V>
        ? V
        : never
      : DeepReadonlyValue<Exclude<T, Primitive>, Arg, false>);

/**
 * An empty object as an argument. `{}` takes every value but `null` and `undefined`. This rejects
 * a primitive, an array, a function, a promise and every class instance, which has no implicit
 * index signature. At the root an existing value is a class instance too, so the root also takes
 * any Val.
 */
export type EmptyField = { readonly [key: string]: never };

/**
 * Rejects a Val where a payload declares a plain object below the root. A Val declares the brand
 * key private, so it does not fit this public one.
 */
export type NotVal = { readonly [PhantomBrand]?: never };

/** The payload, or the annotated version of it when it breaks the allowed-type rules. */
export type Checked<T> = [T] extends [Validate<T>] ? T : Validate<T>;

/**
 * `true` for a payload the rules allow that holds what the declared traits require, and the reason
 * otherwise. Every gate takes an {@link AnyVal}, which carries `Verdict<true>`, so a broken
 * declaration fails where the type is used.
 *
 * The check lives in a private field's type. That position is not read while a type alias
 * resolves, which is what lets a payload reference the Val it belongs to: comparing the payload
 * against its validated form reads its properties, and that is the circularity {@link Rec} cannot
 * break on its own.
 *
 * `T extends Validate<T>` is the natural spelling. On a type alias that is TS2313 "circular
 * constraint", hence the conditional.
 */
// `any` and `never` satisfy every constraint and every branch below, so they are read first.
type Verdicted<T, Tr extends AnyTrait, Fit extends boolean> = 0 extends 1 & T
  ? Invalid<"a payload cannot be `any` or `never`">
  : [T] extends [never]
    ? Invalid<"a payload cannot be `any` or `never`">
    : Checks<T, Tr, Fit>;

type Checks<T, Tr extends AnyTrait, Fit extends boolean> = [T] extends [Validate<T>]
  ? Fits<T, Tr> extends true
    ? Fit extends true
      ? Fitting<T, true>
      : true
    : Invalid<Extract<Fits<T, Tr>, string>>
  : Validate<T>;

/** The declared payload, with the fields the traits require when it is a record. */
type Holding<T, Tr extends AnyTrait> = [Tr] extends [never]
  ? T
  : IsRecord<T> extends true
    ? // A payload that redeclares a trait's field is rejected. Here the payload's declaration of the field replaces the trait's, because the two would resolve each other where both hold a `Rec`.
      [keyof T & keyof FieldsOf<Tr>] extends [never]
      ? T & FieldsOf<Tr>
      : T & Omit<FieldsOf<Tr>, keyof T>
    : T;

/** Reads the keys alone: a field may reference the Val being declared, see {@link Rec}. */
type IsRecord<T> = [T] extends [Primitive] ? false : number extends keyof T ? false : true;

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
type DeclarableTraits<Tr, T> = [Tr] extends [infer R extends AnyTrait]
  ? Fits<T, R> extends true
    ? unknown
    : Invalid<Extract<Fits<T, R>, string>>
  : unknown;

/** Whether the payload holds what the traits' shape requires. */
type Agrees<T, Tr extends AnyTrait> =
  IsRecord<T> extends false
    ? DeepReadonly<Checked<T>> extends ShapeOf<Tr>
      ? true
      : Unheld<Tr>
    : [ShapeOf<Tr>] extends [never]
      ? "the traits' shapes contradict each other; no payload holds them all"
      : // A shape that is a primitive, even in part, has no field for a record to disagree with.
        [ShapeOf<Tr>] extends [Primitive]
        ? "the payload does not hold what the trait requires"
        : Redeclared<T, Tr>;

/** Read only once the payload fails, so a Val that holds its traits pays nothing for it. */
type Unheld<Tr extends AnyTrait> = [ShapeOf<Tr>] extends [never]
  ? "the traits' shapes contradict each other; no payload holds them all"
  : "the payload does not hold what the trait requires";

/** A member name two of the traits declare. A Val registers each name once. */
type Overlap<B> = {
  [N in keyof B]: keyof B[N] & { [O in Exclude<keyof B, N>]: keyof B[O] }[Exclude<keyof B, N>];
}[keyof B];

// Reads the keys alone, because reading a field that holds a `Rec` would resolve the Val being declared.
type Redeclared<T, Tr extends AnyTrait> = [keyof T & keyof FieldsOf<Tr>] extends [never]
  ? [Contradicted<FieldsOf<Tr>>] extends [never]
    ? true
    : `no value fits every declaration of ${Code<Contradicted<FieldsOf<Tr>>>}`
  : `a payload cannot redeclare the trait's field ${Code<(keyof T & keyof FieldsOf<Tr>) & string>}; the trait already adds it`;

/** A field that two traits declare with types no value fits together. */
type Contradicted<S> = {
  [K in keyof S & string]-?: [S[K]] extends [never] ? K : never;
}[keyof S & string];

// Spelled without an escaped backtick, which the declaration bundler drops the whole file over.
// oxlint-disable-next-line typescript/no-unnecessary-template-expression -- see above
export type Code<S extends string> = `${"`"}${S}${"`"}`;

// Distributes over the union to collect one parameter position per member, which infers as their
// intersection. A single trait is its own intersection, and so is `never`.
export type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never;

/**
 * The payload, or an empty object where the brand has nothing to attach to. `null & Phantom` is
 * `never`, and `never` satisfies every gate, so a payload the rules reject here would pass as a
 * value. `any` would swallow the brand the same way. The rule that rejected it is in the verdict
 * either way.
 */
type Grounded<T> = 0 extends 1 & T
  ? Record<never, never>
  : [T] extends [never]
    ? Record<never, never>
    : [T] extends [{}]
      ? T
      : Record<never, never>;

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
export type UncheckedVal<
  K extends string,
  T,
  Tr extends AnyTrait = never,
  Fit extends boolean = false,
> = DeepReadonly<Grounded<Holding<T, Tr>>> &
  Phantom<K, Holding<T, Tr>> &
  Verdict<
    IsOneLiteral<K> extends false
      ? Invalid<"a Val's brand must be one string literal">
      : Verdicted<T, Tr, Fit>
  > &
  TraitBrand<Tr>;

export { Val };

/** The Val's brand string. */
export type BrandOf<V extends AnyVal> = V extends Phantom<infer K, unknown> ? K : never;

/** The payload as the declaration wrote it, {@link Rec} markers included. */
type Declared<V> = V extends Phantom<string, infer T> ? T : never;

/**
 * The Val's payload type, with the brand removed at every depth: a nested Val, and the one a
 * {@link Rec} references, is its payload too.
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
 * `implCreate`. It reports any other named data type.
 *
 * Not {@link PayloadOf}, which extracts the payload from a Val.
 */
export type Payload<T extends Allowed<T, "Payload">> = Validate<T, true, "Payload">;

// Every nested Val and {@link Rec} opened to its payload, and nothing else changed: the `readonly`
// the declaration wrote stays, and so does the mutability {@link Val.unwrap} hands back. The marker
// is the declaration's, so no type derived from the payload may carry it.
//
// A homomorphic mapped type covers a tuple, and keeps its length, its positions and its mutability.
type Opened<T> = [T] extends [never]
  ? never
  : [T] extends [Collection]
    ? T extends RecordOf<infer K, infer V>
      ? { [P in OpenedKey<K>]?: Opened<V> }
      : never
    : IsRec<T> extends true
      ? T extends Rec<infer V>
        ? Opened<Declared<V>>
        : T
      : [T] extends [AnyVal]
        ? Opened<Declared<T>>
        : [T] extends [Primitive]
          ? // A Val holding a primitive, as `UserId` in `UserId | null`, extends `Primitive` too.
            [Extract<T, AnyVal>] extends [never]
            ? T
            : Exclude<T, AnyVal> | Opened<Declared<Extract<T, AnyVal>>>
          : number extends keyof T
            ? // Rebuilds an array with `Array`, whose type argument is deferred. A mapped type over the array would resolve a `Rec` of the Val being opened.
              // Reads each member of a union separately. A tuple with a rest element has a `number` length too, but only an array satisfies `E[] extends T`.
              T extends unknown
              ? (
                  T extends readonly (infer E)[] ? (E[] extends T ? true : false) : false
                ) extends true
                ? "push" extends keyof T
                  ? Opened<T[number & keyof T]>[]
                  : readonly Opened<T[number & keyof T]>[]
                : { [I in keyof T]: Opened<T[I]> }
              : never
            : [T] extends [object]
              ? { [K in keyof T]: Opened<Exclude<T[K], undefined>> | Extract<T[K], undefined> }
              : [Extract<T, Primitive>] extends [never]
                ? T
                : Extract<T, Primitive> | Opened<Exclude<T, Primitive>>;

/**
 * The payload as constructors, `Val.of` and a custom seal accept it.
 *
 * Deep-readonly, so that a constructor also accepts a payload taken from an existing value. A
 * constructor takes a mutable payload too, and every one except `nocopy` deep-copies it. In a custom
 * seal, it prevents the seal from changing the payload.
 */
export type SeedOf<V extends AnyVal> = DeepReadonly<Declared<V>, true>;

type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

type ReadonlyKey<T, K extends keyof T> = Equal<Pick<T, K>, Readonly<Pick<T, K>>>;

/**
 * The default seal without the copy. Like a cast, it is the caller's word that nothing else holds
 * the payload, so it takes a mutable one too: a value from a library need not be cast to readonly
 * first.
 */
// Exported, as `Sync` and `Drafts` are, so a user's `.d.ts` references it through `valof/internal/val`.
export type Nocopy<V extends AnyVal, R = V> = (value: SeedOf<V>) => R;

/**
 * The recipe `patch` takes: a function that assigns to a {@link Draft} of the payload.
 *
 * `(d) => { d.name = "b"; d.street.no = 2; }` sets two fields and leaves the rest. Only an
 * assignment changes the value, and each one is checked against its field's type.
 *
 * Internal: a recipe goes inline in the `patch` call, where its type is inferred.
 */
export type Patch<T> = [T] extends [AnyVal]
  ? [T] extends [never]
    ? never
    : 0 extends 1 & T
      ? Recipe<T>
      : Invalid<"`Patch` takes a payload; write `Patch<SeedOf<V>>`">
  : Recipe<T>;

// `never` for an array or a primitive, which `patch` leaves out.
type Recipe<T> = T extends object
  ? T extends ReadonlyArray<unknown> | AnyVal
    ? never
    : (draft: Draft<T>) => void
  : never;

/**
 * The payload a {@link Patch} recipe assigns to. A plain object field is a draft too. A Val and an
 * array are read-only: assign a new one, built by its own constructor or `patch`.
 *
 * The draft stands for the value only while the recipe runs. Inside it, a draft is not the node
 * it stands for, so `d.street === value.street` is false.
 */
export type Draft<T> = { -readonly [K in keyof T]: Drafted<T[K]> };

// The draft `D` with the keys `X` read-only, for `Unpatchable`. They come from the payload `T`,
// because an object in the draft is writable.
type Held<D, T, X extends keyof T> = [X] extends [never]
  ? D
  : { [K in Exclude<keyof D, X>]: D[K] } & { readonly [K in X]: T[K] };

/** The draft without the keys `X`, as a plugin's state holds it, or `undefined` as it is. */
export type Without<D, X> = [X] extends [never]
  ? D
  : [D] extends [undefined]
    ? D
    : Omit<D, X & string>;

type Drafted<T> = T extends AnyVal | ReadonlyArray<unknown> ? T : T extends object ? Draft<T> : T;

/**
 * `patch`, data-first and data-last. The recipe is a type parameter so its return type can be
 * read: an async recipe would write to its draft after `patch` returned.
 */
// The `infer` reads `Patch<T>`, without `X`. A conditional with an `infer` that depends on a step's
// type parameter, as `X` does under `option`, compares different from its own declaration.
export type PatchFn<V, R, T, X extends keyof T> =
  Patch<T> extends (draft: infer D) => void ? PatchBy<V, R, Held<D, T, X>> : never;

type PatchBy<V, R, D> = {
  <F extends (draft: D) => void>(recipe: F & Sync<F> & Drafts<F, D>): (self: V) => R;
  <F extends (draft: D) => void>(value: V, recipe: F & Sync<F> & Drafts<F, D>): R;
};

// `never` is a recipe that only throws, and `any` fits `void` too.
export type Sync<F> = F extends (...args: never[]) => infer T
  ? [T] extends [void]
    ? unknown
    : [T] extends [PromiseLike<unknown>]
      ? Invalid<"a recipe runs synchronously: await before `patch`, not inside the recipe">
      : Invalid<"a recipe assigns to its draft and returns nothing">
  : unknown;

// A parameter typed with a key the draft lacks, or with a key made writable or optional, would let
// the recipe write keys the draft does not allow: the tag, an `Unpatchable` key, a nested Val. Each
// member of a union is checked. One holding at least one of the draft's keys, each as the draft has
// it or read-only, fits.
export type Drafts<F, D> = F extends (...args: infer A) => unknown
  ? A extends [infer P, ...unknown[]]
    ? true extends Mismatch<P, D>
      ? Invalid<"a recipe's parameter is the draft; leave its type to inference">
      : unknown
    : unknown
  : unknown;

// Distributes over a union, so each member is compared on its own.
// A key the parameter keeps read-only is compared as read-only, since the recipe then writes less.
// A parameter with no key of the draft reaches no field, so it is rejected. An empty payload's
// draft has an index signature and no field to write, so it takes any parameter.
type Mismatch<P, D> = string extends keyof D
  ? never
  : P extends unknown
    ? [keyof P & keyof D] extends [never]
      ? true
      : Same<Homomorphic<P>, Pick<D, keyof P & keyof D>> extends true
        ? never
        : Same<Homomorphic<P>, Homomorphic<AsRead<Pick<D, keyof P & keyof D>, P>>> extends true
          ? never
          : true
    : never;

type AsRead<D, P> = {
  [K in keyof D as K extends ReadOnly<P> ? never : K]: D[K];
} & { readonly [K in keyof D as K extends ReadOnly<P> ? K : never]: D[K] };

type ReadOnly<P> = { [K in keyof P]: ReadonlyKey<P, K> extends true ? K : never }[keyof P];

type Homomorphic<P> = { [K in keyof P]: P[K] };

export type Same<A, B> =
  (<Y>() => Y extends A ? 1 : 2) extends <Y>() => Y extends B ? 1 : 2 ? true : false;

export type AnyFn = (...args: never[]) => unknown;

/** What a companion may hold besides members: constants, lookup tables, and so on. */
export type NonFn = Primitive | undefined | readonly unknown[] | Record<string, unknown>;

/**
 * Names the library reserves on a companion. A function taking one would shadow it, so both
 * entry points reject them: `.impl` through {@link CompanionMembers}, a trait member through
 * `Declarable`.
 *
 * Everything here has a step of its own. A `seal` whose first parameter accepts the Val, common for
 * primitive payloads, would otherwise satisfy the index signature and attach as an ordinary
 * function, leaving `patch` unrouted. The library defines `patch`, and you cannot replace it: a
 * derivation with different rules deserves its own name, and can seal inside it. Use `.implSeal` /
 * `.implCreate`.
 */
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
type RecordNames<V> =
  Declared<V> extends Collection
    ? "set" | "delete" | "has" | "keys" | "values" | "entries" | "fromEntries"
    : never;

/** The members `.implAssoc` accepts: functions with names the library does not reserve. */
export type AssocMembers = Rejected & Record<string, unknown>;

/** The names a record's companion takes for its own members. */
export type RecordMembers<V> = Partial<Record<RecordNames<V>, never>>;

/**
 * What the seal produces, propagated verbatim. The library never inspects it, so `Result` and
 * friends need no support here.
 */
type Constructed<V extends AnyVal, F> = F extends (...args: never[]) => infer R ? R : V;

type SealImpl<V extends AnyVal> = (value: SeedOf<V>, sealed: () => V) => unknown;

/**
 * The seal must take the payload and return synchronously. {@link OfPayload} rejects a parameter
 * wider than the payload.
 *
 * Resolves to `unknown` where the seal passes, because `implSeal` intersects this with the seal's
 * own type.
 */
type CheckedSeal<V extends AnyVal, A extends readonly unknown[], R> =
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
  : [A[0], Mismatched<A[0], S>] extends [S, never]
    ? unknown
    : Invalid<"a seal's parameter is the read-only payload; remove its annotation, or write `SeedOf<V>`">;

// `true` where `P` has a key that `S` lacks or a writable key, at any depth. Assignability alone
// accepts `{ a: 1; b?: 2 }` for `{ a: 1 }`, and ignores `readonly`. Each member of a union `P` is
// compared with its counterparts in `S`, because the keys of all of `S` together would accept a key
// of one member added to another. The Vals in `P` have to be the ones in `S`, because assignability
// accepts `City & { readonly at: { x: number } }` for a `City` whose `x` is read-only. `any` is
// accepted.
type Mismatched<P, S, Seen = never> = 0 extends 1 & P
  ? never
  : P extends Primitive | undefined
    ? P extends AnyVal
      ? Same<P, Extract<S, AnyVal>> extends true
        ? never
        : true
      : never
    : [Exclude<S, Primitive | undefined>] extends [never]
      ? true
      : MismatchedIn<
          P,
          FittingIn<Exclude<S, Primitive | undefined>, P>,
          Exclude<S, Primitive | undefined>,
          Seen
        >;

// The members of `S` that are assignable to `P`. There is more than one where `P` merges them, as
// `{ k: "a" | "b" }` does.
type FittingIn<S, P> = S extends P ? S : never;

// Where `P` is narrower than a member of `S` (no member of `S` is assignable to `P`), check `P`
// against each member of `S` individually so keys from different members cannot mix.
type MatchesMember<P, S, Seen> = S extends unknown
  ? [P, KeyOf<P>] extends [S, KeyOf<S>]
    ? [S] extends [AnyVal]
      ? Same<P, S>
      : (<T>() => T extends [P, S] ? 1 : 2) extends Seen
        ? true
        : [
              | Writable<P>
              | {
                  [K in Entry<S>]: Mismatched<ValueIn<P, K>, ValueIn<S, K>, Seen | Compared<P, S>>;
                }[Entry<S>],
            ] extends [never]
          ? true
          : never
    : never
  : never;

// `KeyOf<F>` gives the keys that every counterpart has. The counterparts have to accept `P` too,
// since one can declare a key that is optional in `P`. A one-element `[P] extends [F]` would make a
// builder's emitted declaration differ from its source.
//
// `Seen` holds each pair of `P` and `F` already compared, so the comparison ends for a payload that
// references itself without `Rec`. Each is held as a function type, which TypeScript compares by
// identity. The function type is written out twice, because with an alias TypeScript would compare
// by assignability, and miss an optional key.
type MismatchedIn<P, F, S, Seen> = [P, KeyOf<P>] extends [F, KeyOf<F>]
  ? [F] extends [AnyVal]
    ? Same<P, F> extends true
      ? never
      : true
    : (<T>() => T extends [P, F] ? 1 : 2) extends Seen
      ? never
      : | Writable<P>
        | {
            [K in Entry<F>]: Mismatched<ValueIn<P, K>, ValueIn<F, K>, Seen | Compared<P, F>>;
          }[Entry<F>]
  : [F] extends [never]
    ? true extends MatchesMember<P, S, Seen>
      ? never
      : true
    : true;

// An array is left out, because TypeScript can treat a deeply nested array as identical to the
// arrays inside it, as with `A<A<A<A<A<T>>>>>` where `A<T>` is `readonly T[]`.
type Compared<P, S> = P extends readonly unknown[] ? never : <T>() => T extends [P, S] ? 1 : 2;

// `true` where `P` has a writable key. `SealImpl` rejects a writable array. `Homomorphic` keeps a
// named key beside an index signature, which `keyof` leaves out.
type Writable<P> = P extends readonly unknown[]
  ? never
  : Same<Homomorphic<P>, Readonly<P>> extends true
    ? never
    : true;

// The keys to compare values under: an object's, a tuple's positions, or `number` for an array.
type Entry<S> = S extends readonly unknown[]
  ? number extends S["length"]
    ? number
    : keyof S & `${number}`
  : keyof S;

// For a string index signature, `keyof` gives `string | number`, or `string` alone where a mapped
// type declares it, so `number` is added to both.
type KeyOf<T> = string extends keyof T ? keyof T | number : keyof T;
type ValueIn<T, K> = K extends keyof T ? T[K] : never;

export type Synchronous<R, Checked> =
  // `any` is exempt. It matches a promise as it matches everything, so it shows nothing.
  0 extends 1 & R
    ? Checked
    : [Extract<R, PromiseLike<unknown>>] extends [never]
      ? Checked
      : Invalid<"a seal is synchronous; await before sealing">;

/**
 * What `create` returns: the payload, or the entries of a {@link ValRecord}, since a plain object
 * could hide entries.
 */
type SourceOf<V extends AnyVal> = [Declared<V>] extends [Collection]
  ? Gathered<Declared<V>>
  : SeedOf<V>;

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

/**
 * `patch` derives by sealing the new payload. With a custom seal it propagates whatever the seal
 * returns. Without one the default seal is the copy, so it returns the Val.
 */

/** Type-only carrier for {@link Unpatchable}. */
export declare class UnpatchablePhantom<K extends string> {
  readonly [UnpatchableKey]: K;
}

/**
 * Removes `seal`, `create`, `fromRaw`, or a member registered with `.impl` or `.implAssoc`, from the
 * companion. A union removes several. A step's function still receives them. `.build()` rejects a
 * name that no step registered.
 *
 * Where `create` generates what a caller must not pass, such as an id, remove both `seal` and
 * `fromRaw`. Each of them accepts an id the caller chose.
 *
 * ```ts
 * const User = Val.companion<User>()
 *   .option<Private<"seal" | "fromRaw">>()
 *   .use(schema(UserSchema))
 *   .implCreate((name: string) => ({ id: crypto.randomUUID(), name }))
 *   .build();
 * ```
 */
export declare class Private<K extends string> {
  readonly [PrivateNames]: K;
}

export type Shown<A, H> = [H] extends [never] ? A : Omit<A, H & string>;

/** The names that an option, or each option in a union, hides. */
export type HiddenBy<X> = X extends Private<string> ? X[typeof PrivateNames] : never;

/**
 * Takes keys out of `patch`: the companion's, and the one a step's function receives.
 *
 * For what a `create` generates and nothing afterwards may change: an id, a `createdAt`, a version
 * counter.
 *
 * ```ts
 * const User = Val.companion<User>().option<Unpatchable<"id" | "createdAt">>().build();
 * ```
 */
// `any` satisfies every constraint, so the type itself reports it. It reads the key through
// `infer`, because against the constraint, `1 & K` resolves to `never` before `K` is known.
export type Unpatchable<K extends string> = [K] extends [infer X]
  ? 0 extends 1 & X
    ? Invalid<"`Unpatchable` takes key names, not `any`">
    : UnpatchablePhantom<K>
  : never;

// What `option` takes. A record has no `patch` to restrict. `Private` takes any name here:
// `Hideable` rejects one that no step can register, and `Unregistered` one that no step did.
// The phantom rather than `Unpatchable`, which is an `Invalid` for a payload with no key.
type CompanionOption<V extends AnyVal> =
  | Private<string>
  | ([Declared<V>] extends [Collection] ? never : UnpatchablePhantom<keyof SeedOf<V> & string>);

// `"create"` where `implCreate` registered one. A Val has no default `create`, as a variant has.
type Created<N> = [N] extends [undefined] ? never : "create";

// The names `Private` cannot hide. A trait's member is one, because `dyn` calls it.
type Unhideable<V extends AnyVal> =
  | Unhidden
  | Promised<V>
  | ([Declared<V>] extends [Collection] ? "seal" | RecordNames<V> : never);

// `option`'s parameters: none, or the reason the type argument is rejected. A missing argument is
// `never`, and `any` satisfies every constraint. Options joined with `&` would hide only the names
// they share, or nothing. `Kept` holds the names `Private` cannot hide, and a wide `string`
// contains them.
export type NoOption<X, Kept> = [X] extends [never]
  ? [missing: OneOption]
  : [Joined<X>] extends [never]
    ? [HiddenBy<X> & Kept] extends [never]
      ? []
      : [kept: Invalid<"`Private` cannot hide a trait's member, or a name the companion keeps">]
    : [joined: OneOption];

// The keys `Unpatchable` may list on `V`. A record has no `patch` to restrict.
type PatchableKeys<V extends AnyVal> = [Declared<V>] extends [Collection]
  ? never
  : keyof SeedOf<V> & string;

// Why `build` rejects the chain: one message for each hidden name that no step registered. `At` is
// `"Circle."` for a name that a variant's `option` hides.
export type Unregistered<Hidden, Names, At extends string = ""> = Hidden extends Names
  ? never
  : `no step registers the member "${At}${Hidden & string}" that \`Private\` hides`;

type OneOption =
  Invalid<'`option` takes one option, as in `.option<Private<"seal">>()`, or several joined with `|`'>;

// The members of the union that are options joined with `&`.
type Joined<X> =
  X extends Private<string>
    ? Same<X, Private<X[typeof PrivateNames]>> extends true
      ? never
      : X
    : X extends UnpatchablePhantom<string>
      ? Same<X, UnpatchablePhantom<X[typeof UnpatchableKey]>> extends true
        ? never
        : X
      : X;

// The options a builder holds, one entry for each `option` or `use`.
export type Options = readonly unknown[];

/** The keys that an option, or each option in a union, takes out of `patch`. */
export type UnpatchableKeys<X> =
  X extends UnpatchablePhantom<string> ? X[typeof UnpatchableKey] : never;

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
 * What `.impl` accepts once a name is taken: anything but a name a trait already uses, its shared
 * members included, or one an earlier step registered. Shadowing a trait's member would make
 * `User.greet(u)` and `Greetable.greet(u)` disagree.
 *
 * The check is placed on the parameter rather than the constraint. In the constraint the inferred
 * `M & T` stops satisfying {@link CompanionMembers}, and `equals` breaks with it.
 */
export type Grown<Taken, M> = M & {
  [K in keyof M]: K extends Taken ? Invalid<"this name is already taken"> : unknown;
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
 * where it is declared, so it never reaches a companion. See {@link Val}.
 *
 * `Tr` infers only through a branch that names it structurally, as `TraitCompanion<Tr, G>` does.
 * Members passed in the companion's place leave `Tr` at its constraint, where `NamesOf<Tr>` is
 * `string`. The first branch catches that before the rest read a name that is not there.
 *
 * `V` is unconstrained so an enum's variant can name it. Intersected with {@link AnyVal} to meet a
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

/** What the companion form takes once the trait itself has answered for every {@link Final}. */
export type Complete<Tr extends LoneTrait<Tr>, G> = [Exclude<FinalsOf<Tr>, keyof G>] extends [never]
  ? TraitCompanion<Tr, G>
  : "this trait's companion has not implemented every member declared Final";

/**
 * The second argument, absent where the trait answered for every member itself. Optional where `Tr`
 * was not inferred, so a call passing the function alone reports {@link Takes}'s message rather
 * than a missing argument.
 */
export type Passes<Tr extends AnyTrait, G, I, S> =
  // `NoInfer` for the type cost: see `Supplied`.
  string extends NamesOf<Tr>
    ? [impl?: unknown]
    : [keyof Omit<MembersOf<Tr>, keyof G>] extends [never]
      ? [impl?: (supplied: NoInfer<S>) => I & Arity<I> & ThisType<undefined>]
      : [impl: (supplied: NoInfer<S>) => I & Arity<I> & ThisType<undefined>];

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

// A Val whose payload is not known to be a record can declare a trait: `any` and `never` fit
// `Collection`, and a builder over `any`, as an unresolved import gives, keeps the step.
type CanDeclareTrait<V extends AnyVal> = 0 extends 1 & Declared<V>
  ? true
  : [Declared<V>] extends [never]
    ? true
    : [Declared<V>] extends [Collection]
      ? false
      : true;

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
 * The members the steps registered, as the companion holds them and as a later step's function
 * receives them.
 */
export type Prior<V, M, A> = Duals<M, V> & Looses<A>;

/** The steps a companion has taken. `"members"` stands for every step of the chain's second half. */
type Taken = "option" | "implSeal" | "implCreate" | "members";

// `option`, or why it is rejected once the steps `D` are taken, `option` included. Where it could
// follow a step whose function received `patch`, `Unpatchable` would not restrict that `patch`.
export type First<D, Step> = [D] extends [never]
  ? Step
  : Invalid<"write `.option` once, before the steps it restricts">;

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
      ) => Grown<keyof T | keyof A | Promised<V>, M> & Arity<M> & ThisType<undefined>,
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
        LooseArity<M> &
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
  } & (CanDeclareTrait<V> extends true
    ? {
        /**
         * Implements a trait the type declares. A function passed as the second argument returns the
         * members the trait leaves open, and any override of its non-{@link Final} defaults, with
         * their first parameter fixed to the Val as everywhere else. A trait that leaves no member
         * open needs no second argument.
         *
         * A member the trait declared {@link Final} is not returned here. It arrives unchanged, and
         * nothing can override it.
         *
         * A member taking more than one argument can be called {@link https://jo16oh.github.io/valof/latest/adding-functions.html#call-a-member-with-the-value-last | with the value first or last}.
         */
        implTrait: <Tr extends LoneTrait<Tr>, G, I extends Implement<Tr, G, V>>(
          trait: Takes<V, Tr, T & A, Complete<Tr, G>>,
          ...impl: Passes<Tr, G, I, Supplied<V, N, F, O, T, A>>
        ) => ValBuilder<V, N, F, O, T & Unbound<MembersOf<Tr>, V>, D | "members", A>;
      }
    : unknown);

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
          noseal: <G extends AnyFn>(
            create: Argumentless<SourceOf<V>, G>,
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
      noseal: (create: AnyFn) => grow({ create, noseal: true }),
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
