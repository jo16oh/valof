import * as valof from "valof";
import type { Val } from "valof";

export const named = <S extends Val.CompanionBuilderState & { val: { readonly name: string } }>(
  b: Val.CompanionBuilder<S>,
) => b.impl(() => ({ shout: (self) => self.name }));

export const qualified = <
  S extends { val: { readonly name: string } } & valof.Val.CompanionBuilderState,
>(
  b: valof.Val.CompanionBuilder<S>,
) => b.impl(() => ({ shout: (self) => self.name }));

export const other = <T extends { state: Val.CompanionBuilderState }>(value: T): T => value;

export type Named = Val.CompanionBuilderState & { val: { readonly name: string } };
export type NamedBuilder = Val.CompanionBuilder<Val.CompanionBuilderState & { val: { readonly name: string } }>;
export type Pair = [Val.CompanionBuilderState & { val: { readonly name: string } }, number];
// prettier-ignore
export type Grouped = (Val.CompanionBuilderState) & { val: { readonly name: string } };
export type Foreign = other.Thing.CompanionBuilderState & { val: { readonly name: string } };
declare namespace other {
  namespace Thing {
    type CompanionBuilderState = unknown;
  }
}
export type Tallies = Val.Record<"Tallies", { [key: string]: number }> & { note: string };
