import type {
  FieldsIn,
  KeysOf,
  Loose,
  MemberNames,
  TraitNames,
  TraitsIn,
  VariantKeys,
} from "../enum.ts";
import type { AnyTrait, FieldsOf } from "../trait.ts";
import type { AnyVal, Code, IsOneLiteral, IsRec, IsUnion, Primitive } from "../val.ts";
import type { kindOf } from "./kind.ts";

// Why an enum's third type argument cannot stand, or `never`. `X` is the argument, `S` the fields
// every variant holds, `Tr` the enum's traits and `Tg` the tag's name.
export type SharedFault<X, S, Tr extends AnyTrait, Tg extends string> =
  Loose<X> extends true
    ? "the third type argument cannot be `any` or `never`; two `Tag`s intersect to `never`"
    : isPlain<X> extends true
      ? SharedRecordFaults<X, S, Tr, Tg>
      : // A type can be of two kinds at once, and this order picks the message. A Val holding a
        // primitive extends the primitive too. An enum is a union of Vals, so it extends `AnyVal`.
        [X] extends [AnyVal]
        ? "the shared fields cannot be a Val or an enum; write its fields"
        : [X] extends [Primitive | ReadonlyArray<unknown>]
          ? "the shared fields must be a record of fields"
          : IsRec<X> extends true
            ? "the shared fields cannot be a `Rec`; write its fields"
            : Contradicting<X> extends true
              ? Contradiction
              : SharedRecordFaults<X, S, Tr, Tg>;

// This type and `VariantsFault`, with the fault types it calls, can stay unresolved, as for a union
// of an object and `` `x${string}` & {} ``. An error then prints their names, so the names are in
// PascalCase.
type SharedRecordFaults<X, S, Tr extends AnyTrait, Tg extends string> =
  | (IsUnion<X> extends true ? "the shared fields cannot be a union" : never)
  | (IsOneLiteral<Tg> extends false ? "the tag's name must be one string literal" : never)
  | (string extends keyof S
      ? "the shared fields cannot be keyed by any string; hold a `Val.Record` in a field"
      : IsOneLiteral<Tg> extends true
        ? Tg extends keyof S
          ? "the tag cannot take the name of a shared field"
          : never
        : never)
  | ([keyof X & KeysOf<FieldsOf<Tr>>] extends [never]
      ? never
      : `the shared fields cannot redeclare the trait's field ${Code<(keyof X & KeysOf<FieldsOf<Tr>>) & string>}; the trait already adds it`)
  | ("match" extends MemberNames<Tr> ? "a trait member cannot take the name `match`" : never);

// Why an enum's variants `D` cannot stand, or `never`. `Tr`, `Tg` and `Held` are the traits, the
// tag's name and the shared keys that the third type argument declares.
export type VariantFault<D, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> =
  Loose<D> extends true
    ? "an enum's variants cannot be `any` or `never`"
    : VariantsFault<D, Tr, Tg, Held>;

type VariantsFault<D, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> =
  | ([VariantKeys<D>] extends [never] ? "an enum needs a variant" : never)
  | ([Extract<keyof D, symbol>] extends [never] ? never : "a variant's name must be a string")
  | {
      [N in VariantKeys<D>]: IsOneLiteral<`${N}`> extends false
        ? "a variant's name must be one string literal"
        : N extends number
          ? "a variant's name must be a string"
          : PayloadFault<D[N], Tr, Tg, Held>;
    }[VariantKeys<D>]
  // The companion reads a member first, so the type would show the library's and run the member.
  | ([MemberNames<Tr> & VariantKeys<D>] extends [never]
      ? never
      : "a trait member cannot take a variant's name");

type PayloadFault<P, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> =
  isPlain<P> extends true
    ? FieldsFault<P, Tr, Tg, Held>
    : // A type can be of two kinds at once, and this order picks the message.
      [P] extends [AnyVal]
      ? "a variant's payload cannot be a Val; write its fields"
      : IsRec<P> extends true
        ? "a variant's payload cannot be a `Rec`; write its fields"
        : Contradicting<P> extends true
          ? Contradiction
          : // `string & {}` extends `object` too.
            [P] extends [Primitive]
            ? NotRecord
            : [P] extends [ReadonlyArray<unknown>]
              ? NotRecord
              : [P] extends [object]
                ? FieldsFault<P, Tr, Tg, Held>
                : NotRecord;

type NotRecord = "a variant's payload must be a record of fields";

type FieldsFault<
  P,
  Tr extends AnyTrait,
  Tg extends string,
  Held extends PropertyKey,
> = string extends keyof P
  ? "a variant's payload cannot be keyed by any string; hold a `Val.Record` in a field"
  : IsOneLiteral<Tg> extends true
    ? Tg extends keyof FieldsIn<P>
      ? "the tag cannot take the name of a field the payload holds"
      : SharedRedeclared<P, Tr, Held>
    : SharedRedeclared<P, Tr, Held>;

// `true` for an object that declares no trait. `kindOf` compares a trait with `AnyTrait`, which
// computes the trait's verdict, so `TraitsIn` looks for a trait first. Without that, a declaration
// whose trait is already circular gets different errors.
type isPlain<P> = [TraitsIn<P>] extends [never]
  ? [kindOf<P>] extends ["object"]
    ? true
    : false
  : false;

type Contradiction = "the traits' shapes contradict each other; no payload holds them all";

// Whether the traits `P` declares have shapes no payload holds together.
type Contradicting<P> = [TraitsIn<P>] extends [never]
  ? false
  : [FieldsOf<TraitsIn<P>>] extends [never]
    ? true
    : false;

// A narrower type belongs under a key of its own. It reads the keys alone, because reading a shared
// field that holds a `Rec` would resolve the enum being declared.
type SharedRedeclared<P, Tr extends AnyTrait, Held extends PropertyKey> = [keyof P & Held] extends [
  never,
]
  ? VariantTraitFault<P, Tr>
  : `a variant cannot redeclare the shared field ${Code<(keyof P & Held) & string>}; give the variant's field another key`;

// `dyn` picks the implementation by the companion it is passed, so the enum's and the variant's
// would answer the same call differently.
type VariantTraitFault<P, Tr extends AnyTrait> = [
  TraitNames<Tr> & TraitNames<TraitsIn<P>>,
] extends [never]
  ? never
  : "a variant cannot declare a trait the enum declares";
