import { createPlugin, createPlugin as plugin, Trait, Val, type Impl, type Self } from "valof";
import * as valof from "valof";

type Named = { readonly name: string };
declare const short: boolean;

export const trimmed = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: v.name.trim() })),
);

export const renamed = createPlugin<Named>()((b) =>
  b.impl(({ seal: brand }) => ({ rename: (self, name: string) => brand({ ...self, name }) })),
);

export const uncopied = createPlugin<Named>()((b) =>
  b.impl((supplied) => ({
    reset: (self) => supplied.seal.nocopy({ ...self, name: "" }),
  })),
);

export const branched = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(short ? { ...v, name: v.name.slice(0, 9) } : v)),
);

export const spreadLast = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, ...(short && { name: "" }) })),
);

type Renames = Trait<"Renames", Named, { blank: (self: Self) => unknown }>;
const Renames = Trait.companion<Renames>().build();
export const blanks = createPlugin<Impl<Renames>>()((b) =>
  b.implTrait(Renames, ({ seal }) => ({ blank: (self) => seal({ ...self, name: "" }) })),
);

export const nested = createPlugin<Named>()((b) =>
  b.use((c) => c.implSeal((v, seal) => seal({ ...v, name: "" }))),
);

export const namespaced = valof.createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const secondBranch = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(short ? v : { ...v, name: "" })),
);

export const maybeSpread = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(short ? v : {}), name: "" } as typeof v)),
);

export const cast = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" } as typeof v)),
);

export const checked = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" } satisfies Named)),
);

export const renamedImport = plugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const nonNull = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }!)),
);

export const maybeRestored = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "", ...(short && v) })),
);

export const caught = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    try {
      return seal(v);
    } catch {
      const next = { ...v, name: "" };
      return seal(next);
    }
  }),
);

export const nullish = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(v ?? {}), name: "" } as typeof v)),
);

export const falsy = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(v || {}), name: "" } as typeof v)),
);

declare const blank: Named | undefined;
export const rightSide = createPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, ...(blank ?? { name: "" }) })),
);
