import { createCompanionPlugin } from "valof";

type Named = { readonly name: string };

const named = createCompanionPlugin<Named>();
export const sealed = named((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));
export const member = named((b) =>
  b.impl(({ seal }) => ({ clear: (self) => seal({ ...self, name: "" }) })),
);

export const exported = createCompanionPlugin<Named>();
export const throughExported = exported((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export function inside() {
  const local = createCompanionPlugin<Named>();
  return local((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));
}

type Steps = { implSeal: (f: (v: Named, seal: (v: Named) => Named) => Named) => Named };
export const shadowed = (named: (f: (b: Steps) => Named) => Named) =>
  named((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));

const again = named;
export const throughAlias = again((b) => b.implSeal((v, seal) => seal({ ...v, name: "" })));

const create = createCompanionPlugin;
export const throughFunction = create<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);
