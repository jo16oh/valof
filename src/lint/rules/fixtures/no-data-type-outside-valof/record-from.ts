import { Val } from "valof";

export type Prices = Val.Record.From<"Prices", { [key: string]: number }>;
export type Boxes = Val.Record.From<"Boxes", { [key: string]: { n: number } }>;
