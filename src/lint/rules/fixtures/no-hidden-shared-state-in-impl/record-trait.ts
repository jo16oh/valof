import { Trait, Val, type Self } from "valof";

type Counted = Trait<"Counted", Record<never, never>, { count: (self: Self) => number }>;
const Counted = Trait.companion<Counted>().build();

type Tags = Val.Record<"Tags", { [tag: string]: true }, Counted>;
const Tags = Val.Record.companion<Tags>()
  .implTrait(Counted, () => {
    let calls = 0;
    return { count: (_t) => ++calls };
  })
  .build();

export const read = [Tags.count];
