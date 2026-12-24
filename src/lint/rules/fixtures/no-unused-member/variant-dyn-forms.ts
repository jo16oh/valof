import { Enum, Trait, type Dyn, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  {
    held: (self: Self) => string;
    destructured: (self: Self) => string;
    escaped: (self: Self) => string;
    unread: (self: Self) => string;
  }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({
    held: (l) => `${Object.keys(l).length}`,
    destructured: (l) => `${Object.keys(l).length}`,
    escaped: (l) => `${Object.keys(l).length}`,
    unread: (l) => `${Object.keys(l).length}`,
  }))
  .build();

type Shape = Enum<
  "Shape",
  { Plain: { p: number } & Loud; Held: { h: number } & Loud; Sent: { s: number } & Loud }
>;
const Shape = Enum.companion<Shape>()
  // Overrides nothing, so a read through another variant must not select it.
  .Plain.implTrait(Loud, () => ({}))
  .Held.implTrait(Loud, () => ({
    held: (v) => `${v.h}`,
    destructured: (v) => `${v.h}`,
    unread: (v) => `${v.h}`,
  }))
  .Sent.implTrait(Loud, () => ({ escaped: (v) => `${v.s}`, unread: (v) => `${v.s}` }))
  .build();
const { Held, Sent } = Shape;

const box = Held.dyn<Loud>(Held.create({ h: 1 }));
const { destructured } = Held.dyn<Loud>(Held.create({ h: 1 }));
const call = (loud: Dyn<Loud>): string => loud.escaped();
export const read = [box.held(), destructured(), call(Sent.dyn<Loud>(Sent.create({ s: 1 })))];
