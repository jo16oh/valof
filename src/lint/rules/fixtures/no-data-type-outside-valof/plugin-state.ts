import type { CompanionBuilder, CompanionBuilderState, Payload } from "valof";
import * as valof from "valof";

export type Named = Payload<{ name: string }>;

export const shouts = <S extends CompanionBuilderState & { val: Named }>(b: CompanionBuilder<S>) =>
  b.impl(() => ({ shout: (self) => self.name }));
// prettier-ignore
export type Grouped = ({ val: Readonly<Named> }) & valof.CompanionBuilderState;

export type Elsewhere = CompanionBuilderState & { note: Named };
export type Bare = { val: Named };
export type NotState = { tag: string } & { val: Named };
export type Direct = CompanionBuilderState & Named;
// prettier-ignore
export type Quoted = CompanionBuilderState & { "val": Named };
export type Written = CompanionBuilderState & { payload: Named };

export const filled = <S extends CompanionBuilderState & { readPayload: Named }>(
  b: CompanionBuilder<S>,
) =>
  b.implSeal((value, sealed) => {
    if (value.name === "") throw new Error("empty name");
    return sealed();
  });
