import type { Named } from "./routed.ts";

export const named = (named: Named): string => named.name;
