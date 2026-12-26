import { Val } from "valof";

export type Order = Val<"Order", { id: string }>;
export const Order = Val.companion<Order>()
  .implSeal((_value, sealed) => sealed())
  .build();
