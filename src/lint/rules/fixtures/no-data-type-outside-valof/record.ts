import { Val, type Payload } from "valof";

export type Prices = Val.Record<"Prices", { [key: string]: number }>;
export type Boxes = Val.Record<"Boxes", { [key: string]: { n: number } }>;
export type Maybe = Val.Record<"Maybe", { [key: string]: number }> | null;

// @ts-expect-error a payload takes no index signature, but the rule still reads into one
export type Keyed = Val<"Keyed", { [key: string]: { n: number } }>;

// Another library's `Record` is no Val, so it cannot use a payload type.
declare namespace Other {
  type Record<B extends string, R> = [B, R];
}
export type Shape = Payload<{ n: number }>;
export type Foreign = Other.Record<"Foreign", Shape>;
export type Stock = Val.Record<"Stock", Record<string, { n: number }>>;
export type Counts = Val.Record<"Counts", Record<string, number>>;
