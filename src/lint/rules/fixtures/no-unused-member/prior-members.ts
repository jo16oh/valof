import { Enum, Trait, Val, type Self } from "valof";

type Loud = Trait<
  "Loud",
  { name: string },
  { shout: (self: Self) => string; hum: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (l) => l.name }))
  .impl(() => ({ hum: (l) => l.name }))
  .build();

type User = Val<"User", { age: number }, Loud>;
const label = ({ held }: { held: () => string }) => ({ labelled: () => held() });
export const User = Val.companion<User>()
  .implAssoc(() => ({ destructured: () => 1, held: () => "a", unread: () => 2 }))
  .impl(({ destructured: one }) => ({ renamed: (_u) => one(), member: (u) => u.age }))
  .implTrait(Loud)
  .impl((supplied) => ({
    dotted: (u) => supplied.member(u) + supplied["renamed"](u),
    loud: (u) => supplied.shout(u),
  }))
  .implAssoc((supplied) => ({
    last: () => {
      const { dotted } = supplied;
      return dotted;
    },
  }))
  .implAssoc(label)
  .build();

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { r: number } }>;
export const Shape = Enum.companion<Shape>()
  .Circle.impl(() => ({ area: (c) => c.r }))
  .Circle.impl(({ area }) => ({ twice: (c) => area(c) * 2 }))
  .Square.impl(() => ({ area: (s) => s.r }))
  .impl(() => ({ area: (s) => s.r }))
  .build();

type Coin = Val<"Coin", Record<never, never>, Loud>;
const other = { kept: () => 1, spared: () => 2 };
export const Coin = Val.companion<Coin>()
  .impl(() => ({ rested: (c) => c.name, beside: (c) => c.name, voiced: (c) => c.name, kept: (_c) => 1, spared: (_c) => 2 }))
  .implTrait(Loud, ({ voiced }) => ({ hum: (c) => voiced(c) }))
  .impl(({ beside, ...rest }) => ({ again: (c) => rest.rested(c) + beside(c) }))
  // A read off another object is not one of the member.
  .implAssoc((supplied) => ({
    elsewhere: () => {
      const { kept } = other;
      return [supplied.seal, kept, other.spared];
    },
  }))
  .build();
