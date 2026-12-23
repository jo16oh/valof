import { Val } from "valof";

export type Prices = Val.Record.From<"Prices", { [key: string]: number }>;
