import { createCompanionPlugin } from "valof";

type Named = { readonly name: string };

// These two are reported at the replaced field.
export const overridden = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const heldObject = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    const next = { ...v, name: "" };
    return seal(next);
  }),
);

export const copied = createCompanionPlugin<Named>()((b) => b.implSeal((v, seal) => seal({ ...v })));
