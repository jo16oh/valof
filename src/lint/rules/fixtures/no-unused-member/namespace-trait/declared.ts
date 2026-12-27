import { Val } from "valof";

import * as traits from "./traits.ts";

export type User = Val<"User", { id: string }, traits.Loud>;
export const User = Val.companion<User>()
  .implTrait(traits.Loud, () => ({ shout: (_u) => "x" }))
  .build();

export const read = User.dyn<traits.Loud>(User.seal({ id: "1" })).shout();
