import { Enum, Trait, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  {
    shout: (self: Self) => string;
    whisper: (self: Self) => string;
    hum: (self: Self) => string;
    sing: (self: Self) => string;
    mute: (self: Self) => string;
  }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({
    shout: (l) => `${Object.keys(l).length}`,
    whisper: (l) => `${Object.keys(l).length}`,
    hum: (l) => `${Object.keys(l).length}`,
    sing: (l) => `${Object.keys(l).length}`,
    mute: (l) => `${Object.keys(l).length}`,
  }))
  .build();

export type Shape = Enum<
  "Shape",
  { Circle: { r: number } & Loud; Square: { side: number } & Loud; Dot: { x: number } & Loud }
>;
export const Shape = Enum.companion<Shape>()
  .Circle.implTrait(Loud, () => ({ shout: (c) => `${c.r}`, hum: (c) => `${c.r}` }))
  .Square.implTrait(Loud, () => ({ shout: (s) => `${s.side}`, hum: (s) => `${s.side}` }))
  .Dot.implTrait(Loud, () => ({ shout: (d) => `${d.x}`, hum: (d) => `${d.x}` }))
  .build();

const { Dot } = Shape;
const circle = Shape.Circle.create({ r: 1 });
const square = Shape.Square.create({ side: 1 });
export const read = [
  // The override on Circle, and the trait's default.
  Shape.Circle.shout(circle),
  Shape.Circle.whisper(circle),
  // The same two through a box.
  Shape.Square.dyn<Loud>(square).hum(),
  Shape.Square.dyn<Loud>(square).sing(),
  // An override through a box of a variant bound to a local name.
  Dot.dyn<Loud>(Dot.create({ x: 1 })).hum(),
];
