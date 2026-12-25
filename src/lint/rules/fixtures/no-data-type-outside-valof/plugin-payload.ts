import { createCompanionPlugin, createCompanionPlugin as plugin, type CompanionPlugin } from "valof";
import type { Payload } from "valof";
import * as valof from "valof";

export type Named = Payload<{ name: string }>;
declare function parse<T>(): T;

export const called = createCompanionPlugin<Named>()((b) => b);
export const renamed = plugin<Named>()((b) => b);
export const namespaced = valof.createCompanionPlugin<Named>()((b) => b);
export const satisfied = ((b) => b) satisfies CompanionPlugin<Named>;

export const other = parse<Named>();
export const inside = createCompanionPlugin<Named>()((b) =>
  b.impl(() => ({ copy: (self) => ({ ...self, ...parse<Named>() }) })),
);

declare const mine: { createCompanionPlugin: <T>() => T };
export const unrelated = mine.createCompanionPlugin<Named>();
// @ts-expect-error a payload type is not a Val
export const same = valof.equals<Named>({ name: "" }, { name: "" });
