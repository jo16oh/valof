import { createCompanionPlugin, type CompanionPlugin } from "valof";

export const greets = createCompanionPlugin<{ readonly name: string }>()((b) =>
  b.impl(() => ({ greet: (self) => self.name })),
);
export const totals = createCompanionPlugin<Record<string, number>, "record">()((b) =>
  b.impl(({ values }) => ({ total: (self) => values(self).length })),
);

export type NamedPlugin = CompanionPlugin<{ readonly name: string }>;
export const only = <P extends CompanionPlugin<{ readonly name: string }>>(plugin: P): P => plugin;
