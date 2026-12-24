import { Val } from "valof";

import * as traits from "./traits.ts";
import { Loud } from "./traits.ts";

export type Admin = Val<"Admin", { id: string }, Loud>;
export const Admin = Val.companion<Admin>()
  .implTrait(Loud, () => ({ shout: (_u) => "x" }))
  .build();

export const read = Admin.dyn<traits.Loud>(Admin.seal({ id: "1" })).shout();
