import type { TagPhantom } from "../../enum.ts";
import type { AnyImpl, AnyTrait, FieldsOf, LooseTrait, MembersOf, NamesOf } from "../../trait.ts";
import type { IsOneLiteral, Primitive } from "../../val.ts";

/** The declaration's own keys, which are the variants and nothing else. `Fault` rejects a numeric or symbol key. */
export type VariantKeys<D> = Extract<keyof D, string | number>;

/** A variant's fields, with the ones its traits require. */
export type FieldsIn<P> = [P] extends [LooseTrait]
  ? Unshared<Pick<P, keyof P>, KeysOf<FieldsOf<P>>> & FieldsOf<P>
  : P;

export type TagIn<X> = [X] extends [TagPhantom<infer T>] ? T : "_tag";

/** `T`, or a placeholder where it is not one literal, so a broken name or tag reports its own fault. */
export type Literal<T extends string> = IsOneLiteral<T> extends true ? T : "?";

/** `any` and `never`, which take every branch of a conditional or none. */
export type Loose<T> = 0 extends 1 & T ? true : [T] extends [never] ? true : false;

/** The variants to build, with a placeholder for `any` and `never`, so the brand reports them alone. */
export type Built<D> = Loose<D> extends true ? { "?": Record<never, never> } : D;

/** The third type argument, with nothing in place of `any` and `never`, for the same reason. */
export type SharedArg<X> = Loose<X> extends true ? Record<never, never> : X;

/** The fields every variant holds, with the ones the enum's traits require. */
export type SharedIn<X> = [TraitsIn<X>] extends [never]
  ? SharedWritten<X>
  : Unshared<SharedWritten<X>, KeysOf<FieldsOf<TraitsIn<X>>>> & FieldsOf<TraitsIn<X>>;

/** The shared fields the declaration writes. An `Impl` stays whole, so the payload rules reject it. */
export type SharedWritten<X> = [X] extends [AnyImpl] ? X : Pick<X, keyof X>;

export type TraitsIn<X> = X extends LooseTrait ? X : never;

/** The traits the enum declares and the ones one variant declares, either of which may be none. */
export type Joined<A, B> = [A] extends [never] ? B : [B] extends [never] ? A : A & B;

export type TraitNames<Tr> = [Tr] extends [never]
  ? never
  : Tr extends AnyTrait
    ? NamesOf<Tr>
    : never;

// `P` without the keys in `Held`, where it declares them. A declaration that redeclares a field is
// rejected. This keeps one declaration of the field, because two would resolve each other where
// both hold a `Rec`.
export type Unshared<P, Held extends PropertyKey> = [keyof P & Held] extends [never]
  ? P
  : Omit<P, Held>;

/** The keys every variant holds: the shared fields and the ones the enum's traits require. */
export type SharedKeys<X> = keyof X | KeysOf<FieldsOf<TraitsIn<X>>>;

// A primitive shape holds no field, so its members are not keys a variant could redeclare.
export type KeysOf<T> = T extends Primitive ? never : T extends unknown ? keyof T : never;

/** The fields a declaration writes, without the ones its traits add. An `Impl` stays whole, so the rules reject it. */
export type Written<P> = [P] extends [AnyImpl]
  ? P
  : [P] extends [LooseTrait]
    ? Pick<P, keyof P>
    : P;

/** Every trait's member names. `keyof` over their union would keep only the shared ones. */
export type MemberNames<Tr extends AnyTrait> =
  MembersOf<Tr> extends infer M ? (M extends unknown ? keyof M : never) : never;
