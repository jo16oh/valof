import * as valof from "valof";
import type { CompanionBuilder, CompanionBuilderState, Val } from "valof";

export const named = <S extends CompanionBuilderState & { val: { readonly name: string } }>(
  b: CompanionBuilder<S>,
) => b.impl(() => ({ shout: (self) => self.name }));

export const qualified = <
  S extends { val: { readonly name: string } } & valof.CompanionBuilderState,
>(
  b: valof.CompanionBuilder<S>,
) => b.impl(() => ({ shout: (self) => self.name }));

export const other = <T extends { state: CompanionBuilderState }>(value: T): T => value;

export type Named = CompanionBuilderState & { val: { readonly name: string } };
export type NamedBuilder = CompanionBuilder<
  CompanionBuilderState & { val: { readonly name: string } }
>;
export type Pair = [CompanionBuilderState & { val: { readonly name: string } }, number];
// prettier-ignore
export type Grouped = (CompanionBuilderState) & { val: { readonly name: string } };
export type Foreign = other.CompanionBuilderState & { val: { readonly name: string } };
declare namespace other {
  type CompanionBuilderState = unknown;
}
export type Tallies = Val.Record<"Tallies", { [key: string]: number }> & { note: string };
export type BadQualified = valof.Val<"BadQualified", { a: number }> & { note: string };
