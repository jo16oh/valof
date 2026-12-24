import { createPlugin } from "valof";

export const greets = createPlugin<{ readonly name: string }>()((b) =>
  b.impl(() => ({ greet: (self) => self.name })),
);
export const totals = createPlugin<Record<string, number>, "record">()((b) =>
  b.impl(({ values }) => ({ total: (self) => values(self).length })),
);
