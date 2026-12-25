import { createCompanionPlugin } from "valof";

type Counts = Record<string, { readonly n: number }>;

export const zeroed = createCompanionPlugin<Counts, "record">()((b) =>
  b.impl(({ set, entries }) => ({
    first: (self) => entries(self).map(([key, value]) => set(self, key, { ...value, n: 0 })),
    last: (self) => entries(self).map(([key, value]) => set(key, { ...value, n: 0 })(self)),
    same: (self) => entries(self).map(([key, value]) => set(self, key, { ...value })),
  })),
);
