import { Val, type Payload } from "valof";

export type Prices = Val.Record.From<"Prices", { [key: string]: number }>;
export type Boxes = Val.Record.From<"Boxes", { [key: string]: { n: number } }>;
export type Maybe = Val.Record.From<"Maybe", { [key: string]: number }> | null;
export type Lists = Val.Record<"Lists", string, number[]> | null;

// @ts-expect-error a payload takes no index signature, but the rule still reads into one
export type Keyed = Val<"Keyed", { [key: string]: { n: number } }>;

// Another library's `Record.From` is no Val, so it cannot use a payload type.
declare namespace Other {
  namespace Record {
    type From<B extends string, R> = [B, R];
  }
}
export type Shape = Payload<{ n: number }>;
export type Foreign = Other.Record.From<"Foreign", Shape>;
