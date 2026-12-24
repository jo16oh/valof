import { createPlugin, type Val, type Val as V } from "valof";
import type * as valof from "valof";

type Named = { readonly name: string };

export function declared<S extends Val.BuilderState & { payload: Named }>(b: Val.Steps<S>) {
  return b.implSeal((v, seal) => seal({ ...v, name: "" }));
}

export const held = <S extends Val.BuilderState & { payload: Named }>(b: Val.Steps<S>) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const configured =
  <S extends Val.BuilderState & { payload: Named }>(blank: string) =>
  (b: Val.Steps<S>) =>
    b.implSeal((v, seal) => seal({ ...v, name: blank }));

export const renamed = <S extends Val.BuilderState & { payload: Named }>(b: V.Steps<S>) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const namespaced = <S extends Val.BuilderState & { payload: Named }>(
  b: valof.Val.Steps<S>,
) => b.implSeal((v, seal) => seal({ ...v, name: "" }));

export const associated = <S extends Val.BuilderState & { payload: Named; kind: "val" }>(
  b: Val.Steps<S>,
) => b.implAssoc(({ seal }) => ({ blank: (v: S["payload"]) => seal({ ...v, name: "" }) }));

export const both = createPlugin<Named>()(
  <S extends Val.BuilderState & { val: Named; payload: Named }>(b: Val.Steps<S>) =>
    b.implSeal((v, seal) => seal({ ...v, name: "" })),
);
