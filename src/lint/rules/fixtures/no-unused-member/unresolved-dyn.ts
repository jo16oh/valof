import { Enum, Trait, Val, type Dyn, type Self } from "valof";

type Loud = Trait<
  "Loud",
  Record<never, never>,
  {
    direct: (self: Self) => string;
    overridden: (self: Self) => string;
    escaped: (self: Self) => string;
    taken: (self: Self) => string;
    unread: (self: Self) => string;
  }
>;
const Loud = Trait.companion<Loud>()
  .impl(() => ({ direct: (l) => `${Object.keys(l).length}` }))
  .build();

type User = Val<"User", { n: number }, Loud>;
const User = Val.companion<User>()
  .implTrait(Loud, () => ({
    overridden: (u) => `${u.n}`,
    escaped: (u) => `${u.n}`,
    taken: (u) => `${u.n}`,
    unread: (u) => `${u.n}`,
  }))
  .build();

// The rule does not follow this name back to `User`.
const Alias = User;
const user = User.seal({ n: 1 });
const call = (loud: Dyn<Loud>): string => loud.escaped();

type Shape = Enum<"Shape", { Circle: { r: number } & Loud }>;
const Shape = Enum.companion<Shape>()
  .Circle.implTrait(Loud, () => ({
    overridden: (c) => `${c.r}`,
    escaped: (c) => `${c.r}`,
    taken: (c) => `${c.r}`,
    unread: (c) => `${c.r}`,
  }))
  .build();
type Other = Enum<"Other", { Circle: { r: number } & Loud }>;
const Other = Enum.companion<Other>()
  .Circle.implTrait(Loud, () => ({
    overridden: (c) => `${c.r}`,
    escaped: (c) => `${c.r}`,
    taken: (c) => `${c.r}`,
    unread: (c) => `${c.r}`,
  }))
  .build();

const { Circle } = Shape;
export function other(): string {
  const { Circle } = Other;
  return Circle.dyn<Loud>(Circle.create({ r: 1 })).taken();
}

export const read = [
  Alias.dyn<Loud>(user).direct(),
  Alias.dyn<Loud>(user).overridden(),
  call(Alias.dyn<Loud>(user)),
  Circle.dyn<Loud>(Circle.create({ r: 1 })).taken(),
];
