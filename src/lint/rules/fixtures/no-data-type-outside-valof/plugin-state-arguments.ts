import type { CompanionBuilder, CompanionBuilderState, Payload } from "valof";
import * as valof from "valof";

export type Named = Payload<{ name: string }>;

export const shouts = <S extends CompanionBuilderState<{ name: string }>>(b: CompanionBuilder<S>) =>
  b.impl(() => ({ shout: (self) => self.name }));
export const totals = <S extends valof.CompanionBuilderState<Record<string, number>>>(
  b: CompanionBuilder<S>,
) => b.impl(({ values }) => ({ total: (self) => values(self).length }));
export const named = <S extends CompanionBuilderState<Named>>(b: CompanionBuilder<S>) => b;

export type State = CompanionBuilderState<{ name: string }>;
export type Intersected = CompanionBuilderState<Named> & { val: { readonly id: string } };
declare function make(): { id: string };
export type Made = CompanionBuilderState<ReturnType<typeof make>> & { note: 1 };

export type Beside = CompanionBuilderState<Named> & {
  note: Named;
};
