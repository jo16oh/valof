import * as valof from "valof";
import type { Val } from "valof";

export const named = <S extends Val.BuilderState & { val: { readonly name: string } }>(
  b: Val.Steps<S>,
) => b.impl(() => ({ shout: (self) => self.name }));

export const qualified = <
  S extends { val: { readonly name: string } } & valof.Val.BuilderState,
>(
  b: valof.Val.Steps<S>,
) => b.impl(() => ({ shout: (self) => self.name }));

export const other = <T extends { state: Val.BuilderState }>(value: T): T => value;

export type Named = Val.BuilderState & { val: { readonly name: string } };
export type NamedSteps = Val.Steps<Val.BuilderState & { val: { readonly name: string } }>;
export type Pair = [Val.BuilderState & { val: { readonly name: string } }, number];
// prettier-ignore
export type Grouped = (Val.BuilderState) & { val: { readonly name: string } };
export type Foreign = other.Thing.BuilderState & { val: { readonly name: string } };
declare namespace other {
  namespace Thing {
    type BuilderState = unknown;
  }
}
