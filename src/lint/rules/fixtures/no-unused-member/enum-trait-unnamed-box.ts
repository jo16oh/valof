import { Enum, Trait, type Dyn, type Self } from "valof";

type Loud = Trait<"Loud", Record<never, never>, { shout: (self: Self) => string }>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a" }))
  .build();

export type Shape = Enum<"Shape", { Circle: { r: number }; Square: { s: number } }, Loud>;
export const Shape = Enum.companion<Shape>()
  .implTrait(Loud, () => ({ shout: (_s) => "s" }))
  .build();

const call = (box: Dyn<Loud>): string => box.shout();
const held = { Shape };
export const read = call(held.Shape.dyn<Loud>(Shape.Circle.create({ r: 1 })));
