import { Enum, Trait, type Self } from "valof";

type Loud = Trait<"Loud", Record<never, never>, { shout: (self: Self) => string }>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a" }))
  .build();

export type Shape = Enum<"Shape", { Circle: { r: number }; Square: { s: number } }, Loud>;
export const Shape = Enum.companion<Shape>()
  .Circle.implTrait(Loud, () => ({ shout: (_c) => "c" }))
  .implTrait(Loud, () => ({ shout: (_s) => "s" }))
  .build();

const circle = Shape.Circle.create({ r: 1 });
export const read = [Shape.Circle.shout(circle), Shape.shout(circle)];
