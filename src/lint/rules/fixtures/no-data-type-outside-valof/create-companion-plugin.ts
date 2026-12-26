import { CompanionPlugin } from "valof";

export const greets = CompanionPlugin.create<{ name: string }>()((b) =>
  b.impl(() => ({ greet: (self) => self.name })),
);
export const totals = CompanionPlugin.create<Record<string, number>>()((b) =>
  b.impl(({ values }) => ({ total: (self) => values(self).length })),
);

export type NamedPlugin = CompanionPlugin<{ name: string }>;
export const only = <P extends CompanionPlugin<{ name: string }>>(plugin: P): P => plugin;
