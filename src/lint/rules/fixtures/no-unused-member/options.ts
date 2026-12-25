import {
  Enum,
  type Private,
  type Self,
  Trait,
  type Unpatchable,
  Val,
  type VariantOf,
} from "valof";

type Doc = Val<"Doc", { id: string; title: string }>;
export const Doc = Val.companion<Doc>()
  .impl(() => ({ trimmed: (d) => d.title.trim(), unread: (d) => d.title }))
  .impl(({ trimmed }) => ({ heading: (d) => `# ${trimmed(d)}` }))
  .option<Private<"trimmed"> | Unpatchable<"id">>()
  .build();
Doc.heading(Doc.seal({ id: "d", title: "t" }));

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
export const Shape = Enum.companion<Shape>()
  .Circle.impl(() => ({ area: (c) => c.r ** 2, idle: (c) => c.r }))
  .Circle.option<Private<"create"> | Unpatchable<"r">>()
  .build();
declare const circle: VariantOf<Shape, "Circle">;
Shape.Circle.area(circle);

type Loud = Trait<"Loud", { name: string }, { hum: (self: Self) => string }>;
const Loud = Trait.companion<Loud>().build();
type User = Val<"User", { id: string }, Loud>;
export const User = Val.companion<User>()
  .option<Unpatchable<"id">>()
  .implTrait(Loud, () => ({ hum: (u) => u.name }))
  .build();

type Id = Val<"Id", string>;
const built = Val.companion<Id>().option<Private<"create">>();
export const Id = built.impl(() => ({ short: (i) => i.slice(0, 4) })).build();
