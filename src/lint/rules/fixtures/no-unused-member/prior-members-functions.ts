import { Val } from "valof";

type Members = Record<"held" | "dotted" | "exported", () => number>;

const held = (({ held }: Members) => ({ viaHeld: () => held() }));

// A const inside a function is not the declaration the step takes.
export function unrelated() {
  const declared = 1;
  return declared;
}

type Coin = Val<"Coin", { cents: number }>;
export const Coin = Val.companion<Coin>()
  .implAssoc(() => ({
    inline: () => 1,
    held: () => 1,
    dotted: () => 1,
    exported: () => 1,
    object: () => 1,
    initializer: () => 1,
    unread: () => 1,
  }))
  .implAssoc((({ inline }) => ({ viaInline: () => inline() })))
  .implAssoc(((held)))
  .implAssoc(declared)
  .implAssoc(shared)
  .implAssoc((supplied) => ({
    viaObject: () => (supplied).object(),
    viaInitializer: () => {
      const { initializer } = ((supplied));
      return initializer();
    },
  }))
  .build();

function declared(supplied: Members) {
  return { viaDeclared: () => supplied.dotted() };
}

export function shared({ exported }: Members) {
  return { viaShared: () => exported() };
}
