import type { CompanionPlugin, CompanionPlugin as Plugin } from "valof";
import type * as valof from "valof";

type Named = { readonly name: string };

export const sealed = ((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }))) satisfies CompanionPlugin<Named>;

export const member = ((b) =>
  b.impl(({ seal }) => ({
    clear: (self) => seal({ ...self, name: "" }),
  }))) satisfies CompanionPlugin<Named>;

export const renamed = ((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }))) satisfies Plugin<Named>;

export const namespaced = ((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }))) satisfies valof.CompanionPlugin<Named>;

export const configured = (blank: string) =>
  ((b) => b.implSeal((v, seal) => seal({ ...v, name: blank }))) satisfies CompanionPlugin<Named>;
