import { Trait, type Self } from "valof";

export type Loud = Trait<"Loud", Record<never, never>, { shout: (self: Self) => string }>;
export const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a" }))
  .build();
