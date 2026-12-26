import { Trait, type Self } from "valof";
// @ts-expect-error -- the module is absent on purpose
import { User, user } from "./elsewhere.ts";

export type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; mute: (self: Self) => string }
>;
export const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a", mute: (_l) => "b" }))
  .build();

export const read = User.dyn<Loud>(user).shout();
