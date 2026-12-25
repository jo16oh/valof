import { createCompanionPlugin, createCompanionPlugin as plugin, Trait, Val, type Impl, type Self } from "valof";
import * as valof from "valof";

type Named = { readonly name: string };
declare const short: boolean;

export const trimmed = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: v.name.trim() })),
);

export const renamed = createCompanionPlugin<Named>()((b) =>
  b.impl(({ seal: brand }) => ({ rename: (self, name: string) => brand({ ...self, name }) })),
);

export const uncopied = createCompanionPlugin<Named>()((b) =>
  b.impl((supplied) => ({
    reset: (self) => supplied.seal.nocopy({ ...self, name: "" }),
  })),
);

export const branched = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(short ? { ...v, name: v.name.slice(0, 9) } : v)),
);

export const spreadLast = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, ...(short && { name: "" }) })),
);

type Renames = Trait<"Renames", Named, { blank: (self: Self) => unknown }>;
const Renames = Trait.companion<Renames>().build();
export const blanks = createCompanionPlugin<Impl<Renames>>()((b) =>
  b.implTrait(Renames, ({ seal }) => ({ blank: (self) => seal({ ...self, name: "" }) })),
);

export const nested = createCompanionPlugin<Named>()((b) =>
  b.use((c) => c.implSeal((v, seal) => seal({ ...v, name: "" }))),
);

export const namespaced = valof.createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const secondBranch = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal(short ? v : { ...v, name: "" })),
);

export const maybeSpread = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(short ? v : {}), name: "" } as typeof v)),
);

export const cast = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" } as typeof v)),
);

export const checked = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" } satisfies Named)),
);

export const renamedImport = plugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" })),
);

export const nonNull = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "" }!)),
);

export const maybeRestored = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, name: "", ...(short && v) })),
);

export const caught = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => {
    try {
      return seal(v);
    } catch {
      const next = { ...v, name: "" };
      return seal(next);
    }
  }),
);

export const nullish = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(v ?? {}), name: "" } as typeof v)),
);

export const falsy = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...(v || {}), name: "" } as typeof v)),
);

declare const blank: Named | undefined;
export const rightSide = createCompanionPlugin<Named>()((b) =>
  b.implSeal((v, seal) => seal({ ...v, ...(blank ?? { name: "" }) })),
);
