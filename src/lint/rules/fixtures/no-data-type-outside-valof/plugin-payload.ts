import { CompanionPlugin, CompanionPlugin as plugin } from "valof";
import type { Payload } from "valof";
import * as valof from "valof";

export type Named = Payload<{ name: string }>;
declare function parse<T>(): T;

export const called = CompanionPlugin.create<Named>()((b) => b);
export const renamed = plugin.create<Named>()((b) => b);
export const namespaced = valof.CompanionPlugin.create<Named>()((b) => b);
export const satisfied = ((b) => b) satisfies CompanionPlugin<Named>;

export const other = parse<Named>();
export const inside = CompanionPlugin.create<Named>()((b) =>
  b.impl(() => ({ copy: (self) => ({ ...self, ...parse<Named>() }) })),
);

declare const mine: { create: <T>() => T; CompanionPlugin: { create: <T>() => T } };
export const unrelated = mine.create<Named>();
export const unrelatedNamespaced = mine.CompanionPlugin.create<Named>();
// @ts-expect-error a payload type is not a Val
export const same = valof.equals<Named>({ name: "" }, { name: "" });
