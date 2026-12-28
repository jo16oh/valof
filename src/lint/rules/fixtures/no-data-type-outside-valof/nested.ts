import { Enum, Val } from "valof";

export type Order = Val<"Order", { total: { amount: number }; lines: { n: number }[] }>;
export type Keyed = Val<"Keyed", Record<"a" | "b", { n: number }>>;
export type Choice = Enum<
  "Choice",
  { A: { box: { n: number } }; B: Record<"a" | "b", { n: number }> }
>;
export type Boxes = Val.Record<"Boxes", { [key: string]: { n: number } }>;
export type Stock = Val.Record<"Stock", Record<string, { n: number }>>;
