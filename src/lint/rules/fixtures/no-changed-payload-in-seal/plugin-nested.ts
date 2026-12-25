import { createCompanionPlugin, Val } from "valof";

type Named = { readonly name: string };
type User = Val<"User", { name: string }>;
type UserState = Val.CompanionBuilderState & { val: User; payload: { name: string }; kind: "val" };

// A function that knows its Val, inside a plugin.
export const known = createCompanionPlugin<Named>()((b) => {
  const inner = (c: Val.CompanionBuilder<UserState>) =>
    c.impl(({ seal }) => ({ clear: (self) => seal({ ...self, name: "" }) }));
  return b.impl(() => ({ inner: (_self) => inner }));
});

// A plugin inside a function that knows its Val.
export const generic = (b: Val.CompanionBuilder<UserState>) =>
  b.use(
    createCompanionPlugin<Named>()((c) =>
      c.impl(({ seal }) => ({ clear: (self) => seal({ ...self, name: "" }) })),
    ),
  );

// `b` holds a companion's builder here, and a plugin's below.
export function held() {
  const b = Val.companion<User>();
  return b.build();
}
export const sameName = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const renamed = createCompanionPlugin<Named>()((b) => {
  const started = b.implAssoc(() => ({ zero: () => 0 }));
  return started.impl(({ seal }) => ({ clear: (self) => seal({ ...self, name: "" }) }));
});

// The builder's Val is known, and only the rest of the type has a type parameter.
export const extended = <T extends { readonly x: 1 }>(
  b: Val.CompanionBuilder<UserState> & { readonly extra?: T },
) => b.impl(({ seal }) => ({ clear: (self) => seal({ ...self, name: "" }) }));
