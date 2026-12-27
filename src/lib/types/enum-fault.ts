import type {
  FieldsIn,
  KeysOf,
  Loose,
  MemberNames,
  TagPhantom,
  TraitNames,
  TraitsIn,
  VariantKeys,
} from "../enum.ts";
import type { AnyTrait, FieldsOf } from "../trait.ts";
import type { Code, IsOneLiteral, IsUnion, MisplacedTag, Primitive } from "../val.ts";
import type { kindOf } from "./kind.ts";

// Why an enum's third type argument cannot stand, or `never`. `X` is the argument, `S` the fields
// every variant holds, `Tr` the enum's traits and `Tg` the tag's name.
export type SharedFault<X, S, Tr extends AnyTrait, Tg extends string> = [
  KindFault<X, SharedMessages>,
] extends [never]
  ? Contradicting<X> extends true
    ? Contradiction
    : SharedRecordFaults<X, S, Tr, Tg>
  : KindFault<X, SharedMessages>;

type SharedMessages = {
  loose: "the third type argument cannot be `any` or `never`; two `Tag`s intersect to `never`";
  union: "the shared fields cannot be a union";
  val: "the shared fields cannot be a Val or an enum; write its fields";
  rec: "the shared fields cannot be a `Rec`; write its fields";
  tag: never;
  notRecord: "the shared fields must be a record of fields";
};

// The types here are in PascalCase, because an error can print their names. They stay unresolved
// where the declaration contains a type parameter.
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
    : [D] extends [TagPhantom<string>]
      ? MisplacedTag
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

type PayloadFault<P, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> = [
  KindFault<P, PayloadMessages>,
] extends [never]
  ? FieldsFault<P, Tr, Tg, Held>
  : KindFault<P, PayloadMessages>;

type PayloadMessages = {
  loose: "a variant's payload cannot be `any` or `never`; write its fields";
  union: "a variant's payload must be a record of fields";
  val: "a variant's payload cannot be a Val; write its fields";
  rec: "a variant's payload cannot be a `Rec`; write its fields";
  tag: MisplacedTag;
  notRecord: "a variant's payload must be a record of fields";
};

// The message in `M` for a `T` that is not a record of fields, or `never`. An enum is a union of
// Vals, so it has one kind, `"val"`.
type KindFault<T, M extends Messages> =
  IsUnion<kindOf<T>> extends true ? M["union"] : ByKind<T, M>[kindOf<T>];

type Messages = Record<"loose" | "union" | "val" | "rec" | "tag" | "notRecord", string>;

type ByKind<T, M extends Messages> = {
  any: M["loose"];
  never: M["loose"];
  val: M["val"];
  rec: M["rec"];
  primitive: M["notRecord"];
  tagged: M["notRecord"];
  array: M["notRecord"];
  unknown: M["notRecord"];
  other: M["notRecord"];
  object: never;
  tag: M["tag"];
  // The payload rules miss the `string` in `string & Named`, and the array in
  // `string[] & RecordOf<string, number>`.
  trait: PrimitiveOrArray<T, M> | (T extends TagPhantom<string> ? M["tag"] : never);
  collection: PrimitiveOrArray<T, M>;
  // The payload rules report these.
  impl: never;
  function: never;
  invalid: never;
  refused: never;
};

type PrimitiveOrArray<T, M extends Messages> = [T] extends [Primitive | ReadonlyArray<unknown>]
  ? M["notRecord"]
  : never;

type FieldsFault<P, Tr extends AnyTrait, Tg extends string, Held extends PropertyKey> =
  Contradicting<P> extends true
    ? Contradiction
    : string extends keyof P
      ? "a variant's payload cannot be keyed by any string; hold a `Val.Record` in a field"
      : IsOneLiteral<Tg> extends true
        ? Tg extends keyof FieldsIn<P>
          ? "the tag cannot take the name of a field the payload holds"
          : SharedRedeclared<P, Tr, Held>
        : SharedRedeclared<P, Tr, Held>;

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
