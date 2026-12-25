import { createCompanionPlugin, type Val, type Val as V } from "valof";
import type * as valof from "valof";

type Named = { readonly name: string };

export function declared<S extends Val.CompanionBuilderState & { payload: Named }>(b: Val.CompanionBuilder<S>) {
  return b.implSeal((v, seal) => seal({ ...v, name: "" }));
}

export const held = <S extends Val.CompanionBuilderState & { payload: Named }>(b: Val.CompanionBuilder<S>) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const configured =
  <S extends Val.CompanionBuilderState & { payload: Named }>(blank: string) =>
  (b: Val.CompanionBuilder<S>) =>
    b.implSeal((v, seal) => seal({ ...v, name: blank }));

export const renamed = <S extends Val.CompanionBuilderState & { payload: Named }>(b: V.CompanionBuilder<S>) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const namespaced = <S extends Val.CompanionBuilderState & { payload: Named }>(
  b: valof.Val.CompanionBuilder<S>,
) => b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const associated = <S extends Val.CompanionBuilderState & { payload: Named; kind: "val" }>(
  b: Val.CompanionBuilder<S>,
) => b.implAssoc(({ seal }) => ({ blank: (v: S["payload"]) => seal({ ...v, name: "" }) }));

export const both = createCompanionPlugin<Named>()(
  <S extends Val.CompanionBuilderState & { val: Named; payload: Named }>(b: Val.CompanionBuilder<S>) =>
    b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const extended = <S extends Val.CompanionBuilderState & { payload: Named }>(
  b: Val.CompanionBuilder<S> & { readonly extra?: true },
) => b.implSeal((v, seal) => seal({ ...v, name: "" }));
