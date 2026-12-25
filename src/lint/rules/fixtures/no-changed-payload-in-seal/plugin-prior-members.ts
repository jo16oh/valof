import { createCompanionPlugin, Trait, Val, type Self } from "valof";

type Named = { readonly name: string };

// A later step's `seal` is reported, beside a member that an earlier step registered.
export const later = createCompanionPlugin<Named>()((b) =>
  b
    .impl(() => ({ initial: (self) => self.name.slice(0, 1) }))
    .impl(({ seal, initial }) => ({ short: (self) => seal({ ...self, name: initial(self) }) })),
);

// A member named `set` is the plugin's own, not a record's.
export const own = createCompanionPlugin<Named>()((b) =>
  b
    .impl(() => ({ set: (self, to: Named) => (to.name === "" ? self : to) }))
    .impl(({ set }) => ({ cleared: (self) => set(self, { ...self, name: "" }) }))
    .implAssoc((supplied) => ({
      emptied: (v: Named) => supplied.set(v as never, { ...v, name: "" }),
    })),
);

type Sets = Trait<"Sets", { name: string }, { set: (self: Self, to: Named) => unknown }>;
const Sets = Trait.companion<Sets>().build();
type User = Val<"User", Record<never, never>, Sets>;
export const User = Val.companion<User>()
  .use(<S extends Val.CompanionBuilderState & { val: User; payload: Named; kind: "val" }>(b: Val.CompanionBuilder<S>) =>
    b
      .implTrait(Sets, () => ({ set: (_self, to) => to }))
      .impl(({ set }) => ({ cleared: (self) => set(self, { ...self, name: "" }) })),
  )
  .build();

// `seal` is reported in a plugin that registers its own `set`.
export const both = createCompanionPlugin<Named>()((b) =>
  b
    .impl(() => ({ set: (self, to: Named) => (to.name === "" ? self : to) }))
    .impl(({ seal }) => ({ cleared: (self) => seal({ ...self, name: "" }) })),
);
