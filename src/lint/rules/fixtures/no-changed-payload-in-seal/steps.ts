import { createPlugin, Enum, Val } from "valof";

type User = Val<"User", { name: string }>;
export const inline = Val.companion<User>()
  .use((b) => b.implSeal((u, seal) => seal({ ...u, name: u.name.trim() })))
  .build();

const held = Val.companion<User>();
export const fromHeld = held.implSeal((u, seal) => seal({ ...u, name: "" })).build();

type Shape = Enum<"Shape", { Circle: { r: number }; Square: { side: number } }>;
export const Shape = Enum.companion<Shape>()
  .Circle.implSeal((c, seal) => seal({ ...c, r: Math.abs(c.r) }))
  .Square.implSeal((q, seal) => seal({ ...q }))
  .build();

type Counts = Val.Record<"Counts", { [key: string]: number }>;
export const Counts = Val.Record.companion<Counts>()
  .implSeal((counts, seal) => seal({ ...counts, total: 0 }))
  .build();

type UserState = Val.BuilderState & { val: User; payload: { name: string } };
export function known(b: Val.Steps<UserState>) {
  return b.implSeal((u, seal) => seal({ ...u, name: "" }));
}

export const inPlugin = createPlugin<{ readonly name: string }>()((b) => {
  const Inner = Val.companion<User>()
    .implSeal((u, seal) => seal({ ...u, name: "" }))
    .build();
  return b.impl(() => ({ inner: (self) => Inner.seal({ name: self.name }) }));
});
type Figure = Enum<"Figure", { Circle: { r: number }; Square: { side: number } }, { name: string }>;
export const Figure = Enum.companion<Figure>()
  .implSeal((s, seal) => seal({ ...s, name: s.name.trim() }))
  .build();
