import { Val } from "valof";

export type User = Val<"User", { id: string }>;
export const User = Val.companion<User>()
  .implSeal((value, seal) => seal(value))
  .build();
