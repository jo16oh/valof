import { Trait, Val, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; mute: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a", mute: (_l) => "b" }))
  .build();

type Soft = Trait<"Soft", Record<never, never>, { sigh: (self: Self) => string }>;
const Soft = Trait.companion<Soft>()
  .impl(() => ({ sigh: (_s) => "c" }))
  .build();

// prettier-ignore
type Both = (Loud & Soft);
export type User = Val<"User", { id: string }, Both>;
export const User = Val.companion<User>()
  .use((b) => b.implTrait(Loud).implTrait(Soft))
  .build();

const user = User.seal({ id: "1" });
export const read = [User.shout(user), User.sigh(user)];
