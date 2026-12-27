import { Trait, Val, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; mute: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a", mute: (_l) => "b" }))
  .build();

export type User = Val<"User", { id: string }, Loud>;
const builder = Val.companion<User>();
export const User = builder.implTrait(Loud, () => ({ shout: (_u) => "x" })).build();
