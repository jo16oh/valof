import { createPlugin } from "valof";

type Named = { readonly name: string };

export const last = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({}, v, { name: "" }))),
);

export const intoCopy = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({ ...v }, { name: "" }))),
);

export const first = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({ name: "" }, v))),
);

export const restored = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(Object.assign({ ...v }, { name: "" }, v))),
);
