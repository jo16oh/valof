import { createCompanionPlugin, type Private, type Unpatchable } from "valof";

type Named = { readonly name: string };

export const after = createCompanionPlugin<Named>()((b) =>
  b.option<Unpatchable<"name">>().implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const before = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })).option<Unpatchable<"name">>(),
);

// A hidden member named `set` is still the plugin's own.
export const own = createCompanionPlugin<Named>()((b) =>
  b
    .impl(() => ({ set: (self, to: Named) => (to.name === "" ? self : to) }))
    .option<Private<"set">>()
    .impl(({ set }) => ({ cleared: (self) => set(self, { ...self, name: "" }) })),
);
