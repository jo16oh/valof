import { Trait, Val, type Self } from "valof";

export type Listed = Trait<
  "Listed",
  Record<never, never>,
  { list: (self: Self, sep: string) => string }
>;
export const Listed = Trait.companion<Listed>().build();

export type Tags = Val.Record<"Tags", { [tag: string]: true }, Listed>;
const list: (t: Tags, sep: string) => string = (t, sep = ",") => Object.keys(t).join(sep);
export const Tags = Val.Record.companion<Tags>()
  .implTrait(Listed, () => ({ list }))
  .build();

export const read = [Tags.list];
