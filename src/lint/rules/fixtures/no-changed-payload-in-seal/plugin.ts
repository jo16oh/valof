import { createPlugin } from "valof";

type Named = { readonly name: string };

// `no-overridden-field-in-plugin` reports these two.
export const overridden = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const heldObject = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    const next = { ...v, name: "" };
    return seal(next);
  }),
);

export const copied = createPlugin<Named>()((b) => b.implSeal((v, seal) => seal({ ...v })));
