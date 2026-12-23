import * as valof from "valof";

export type Lists = valof.Val.Record<"Lists", string, readonly number[]>;
export type Totals = valof.Val.Record.From<"Totals", { [key: string]: readonly number[] }>;
