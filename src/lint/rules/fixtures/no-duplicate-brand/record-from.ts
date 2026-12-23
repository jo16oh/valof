import { Val } from "valof";
export type Prices = Val.Record.From<"Id", Record<string, number>>;
export type Id = Val<"Id", { id: string }>;
