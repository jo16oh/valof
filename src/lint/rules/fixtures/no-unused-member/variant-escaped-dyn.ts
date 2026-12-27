import { Enum, Trait, type Dyn, type Self } from "valof";

type Loud = Trait<"Loud", Record<never, never>, { shout: (self: Self) => string }>;
const Loud = Trait.companion<Loud>().build();

export type Shape = Enum<
  "Shape",
  { Circle: { r: number } & Loud; Square: { side: number } & Loud }
>;
export const Shape = Enum.companion<Shape>()
  .Circle.implTrait(Loud, () => ({ shout: (c) => `${c.r}` }))
  .Square.implTrait(Loud, () => ({ shout: (s) => `${s.side}` }))
  .build();

const call = (box: Dyn<Loud>): string => box.shout();
export const read = call(Shape.Circle.dyn<Loud>(Shape.Circle.create({ r: 1 })));
