import { Val as V } from "valof";
export type Prices = V.Record<"Id", { [key: string]: number }>;
export type UserId = V<"Id", string>;

// Another library's `Record` claims no brand.
declare namespace Other {
  type Record<B extends string, R> = [B, R];
}
export type Foreign = Other.Record<"Id", object>;
