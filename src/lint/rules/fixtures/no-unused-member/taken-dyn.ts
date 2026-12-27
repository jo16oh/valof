import { Enum, Trait, Val, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; hum: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>().build();

type User = Val<"User", { n: number }, Loud>;
const User = Val.companion<User>()
  .implTrait(Loud, () => ({ shout: (u) => `${u.n}`, hum: (u) => `${u.n}` }))
  .build();
const registry = { User };

// The local name is the companion itself, not a variant.
export function fromRegistry(): string {
  const { User } = registry;
  return User.dyn<Loud>(User.seal({ n: 1 })).hum();
}

type Shape = Enum<"Shape", { Circle: { r: number } & Loud; Square: { side: number } & Loud }>;
const Shape = Enum.companion<Shape>()
  .Circle.implTrait(Loud, () => ({ shout: (c) => `${c.r}`, hum: (c) => `${c.r}` }))
  .Square.implTrait(Loud, () => ({ shout: (s) => `${s.side}`, hum: (s) => `${s.side}` }))
  .build();

export function variant(): Shape {
  const { Circle } = Shape;
  return Circle.create({ r: 1 });
}

// Another companion, with the name the variant was taken under above.
type Circle = Val<"Circle", { n: number }, Loud>;
const Circle = Val.companion<Circle>()
  .implTrait(Loud, () => ({ shout: (c) => `${c.n}`, hum: (c) => `${c.n}` }))
  .build();
export const read = Circle.dyn<Loud>(Circle.seal({ n: 1 })).shout();
