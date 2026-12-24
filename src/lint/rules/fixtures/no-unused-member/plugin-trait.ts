import { Enum, Trait, Val, type Dyn, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  { shout: (self: Self) => string; hum: (self: Self) => string; mute: (self: Self) => string }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ shout: (_l) => "a", hum: (_l) => "b", mute: (_l) => "c" }))
  .build();

type Soft = Trait<"Soft", Record<never, never>, { sigh: (self: Self) => string }>;
const Soft = Trait.companion<Soft>()
  .impl(() => ({ sigh: (_l) => "d" }))
  .build();

type Shared = Trait<
  "Shared",
  Record<never, never>,
  { kept: (self: Self) => string; own: (self: Self) => string }
>;
const Shared = Trait.companion<Shared>()
  .impl(() => ({ kept: (_l) => "e", own: (_l) => "f" }))
  .build();

type Boxed = Trait<"Boxed", Record<never, never>, { open: (self: Self) => string }>;
const Boxed = Trait.companion<Boxed>()
  .impl(() => ({ open: (_l) => "g" }))
  .build();

export type User = Val<"User", { id: string }, Loud & Boxed>;
export const User = Val.companion<User>()
  .use((b) => b.implTrait(Loud).implTrait(Boxed))
  .build();

export type Shape = Enum<
  "Shape",
  { Circle: { r: number } & Soft; Square: { side: number } },
  Shared
>;
export const Shape = Enum.companion<Shape>()
  .Circle.use((b) => b.implTrait(Soft))
  .Square.use((b) => b.implTrait(Shared))
  .use((b) => b.implTrait(Shared))
  .build();

const user = User.seal({ id: "1" });
const circle = Shape.Circle.create({ r: 1 });
const square = Shape.Square.create({ side: 1 });
const open = (box: Dyn<Boxed>): string => box.open();
export const read = [
  User.shout(user),
  User.dyn<Loud>(user).hum(),
  open(User.dyn<Boxed>(user)),
  Shape.Circle.sigh(circle),
  Shape.kept(circle),
  Shape.Square.own(square),
];
