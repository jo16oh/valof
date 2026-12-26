import * as valof from "valof";
import type { CompanionBuilderState as State } from "valof";

import type { Other as CompanionBuilderState } from "./other-namespace.ts";

export type Qualified = valof.CompanionBuilderState & { val: { readonly name: string } };
export type Aliased = State & { val: { readonly name: string } };
export type Renamed = CompanionBuilderState & { val: { readonly name: string } };
export type Foreign = other.CompanionBuilderState & { val: { readonly name: string } };
declare namespace other {
  type CompanionBuilderState = unknown;
}
