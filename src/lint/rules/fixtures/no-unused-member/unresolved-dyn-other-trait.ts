import { Trait, Val, type Dyn, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; cry: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>().build();

type Quiet = Trait<
  "Quiet",
  Record<never, never>,
  { shout: (self: Self) => string; cry: (self: Self) => string }
>;
const Quiet = Trait.companion<Quiet>().build();

type User = Val<"User", { n: number }, Loud>;
const User = Val.companion<User>()
  .implTrait(Loud, () => ({ shout: (u) => `${u.n}`, cry: (u) => `${u.n}` }))
  .build();

type Pet = Val<"Pet", { n: number }, Quiet>;
export const Pet = Val.companion<Pet>()
  .implTrait(Quiet, () => ({ shout: (p) => `${p.n}`, cry: (p) => `${p.n}` }))
  .build();

// The rule does not follow this name back to `User`.
const Alias = User;
const user = User.seal({ n: 1 });
const call = (loud: Dyn<Loud>): string => loud.cry();

export const read = [Alias.dyn<Loud>(user).shout(), call(Alias.dyn<Loud>(user))];
