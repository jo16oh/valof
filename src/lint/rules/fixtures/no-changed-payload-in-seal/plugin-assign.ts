import { createCompanionPlugin } from "valof";

type Named = { readonly name: string };

export const last = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({}, v, { name: "" }))),
);

export const intoCopy = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({ ...v }, { name: "" }))),
);

export const first = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({ name: "" }, v))),
);

export const restored = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({ ...v }, { name: "" }, v))),
);
