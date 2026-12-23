import * as valof from "valof";

export type Money = valof.Val<"Money", { amount: number }>;
export type Prices = valof.Val.Record<"Prices", string, { amount: number }>;
export type Totals = valof.Val.Record.From<"Totals", { [key: string]: number }>;
export type Nested = valof.Val<"Nested", { total: { amount: number } }>;
export type Row = { amount: number };

// Another name in a namespace is not the built-in type of that name.
// @ts-expect-error `valof` exports no `Record`
export type Counts = valof.Record<string, number>;

// A namespace that is not an import declares no Val.
declare namespace Other {
  type Val<B extends string, P> = [B, P];
  namespace Val {
    type Record<B extends string, K, V> = [B, K, V];
  }
}
export type Foreign = Other.Val<"Foreign", { n: number }>;
export type Table = Other.Val.Record<"Table", string, { n: number }>;
