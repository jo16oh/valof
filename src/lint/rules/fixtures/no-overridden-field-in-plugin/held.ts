import { createPlugin } from "valof";

type Named = { readonly name: string };

export const trimmed = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    const next = { ...v, name: v.name.trim() };
    return next.name === "" ? undefined : seal(next);
  }),
);

export const shadowed = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    const next = { ...v, name: "" };
    const log = (next: typeof v) => seal(next);
    return next.name === "" ? log(v) : undefined;
  }),
);

export const once = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    const next = { ...v, name: "", n: 0 };
    return next.name ? seal(next) : seal(next);
  }),
);

export const gates = createPlugin<Named>()((b) =>
  b
    .impl((supplied) => {
      const { seal } = supplied;
      return { blank: (self) => seal({ ...self, name: "" }) };
    })
    .impl((supplied) => {
      const brand = supplied.seal;
      return { clear: (self) => brand({ ...self, name: "" }) };
    }),
);

export const reassigned = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    let next = { ...v, name: "" };
    next = { ...v, name: v.name };
    return seal(next);
  }),
);

export const inner = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    const next = { ...v, name: "" };
    if (next.name === "") {
      let next = v;
      return seal(next);
    }
    const each = ({ next }: { next: typeof v }) => seal(next);
    return each({ next: v });
  }),
);

export const declared = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    if (v.name === "") {
      function seal(value: Named) {
        return value;
      }
      return seal({ ...v, name: "" });
    }
    for (const seal of [(value: Named) => value]) seal({ ...v, name: "" });
    const x = { ...v, name: "" };
    try {
      return x.name;
    } catch (x) {
      return seal(x as typeof v);
    }
  }),
);
