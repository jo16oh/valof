import * as valof from "valof";
import type { Val as V } from "valof";

import type { Other as Val } from "./other-namespace.ts";

export type Qualified = valof.Val.CompanionBuilderState & { val: { readonly name: string } };
export type Aliased = V.CompanionBuilderState & { val: { readonly name: string } };
export type Renamed = Val.CompanionBuilderState & { val: { readonly name: string } };
export type Foreign = other.Val.CompanionBuilderState & { val: { readonly name: string } };
declare namespace other {
  namespace Val {
    type CompanionBuilderState = unknown;
  }
}
