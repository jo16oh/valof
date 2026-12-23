import { Val as V } from "valof";
export type Prices = V.Record.From<"Id", Record<string, number>>;
export type Id = V<"Id", { id: string }>;

// Another library's `Record.From` claims no brand.
declare namespace Other {
  namespace Record {
    type From<B extends string, R> = [B, R];
  }
}
export type Foreign = Other.Record.From<"Id", object>;
