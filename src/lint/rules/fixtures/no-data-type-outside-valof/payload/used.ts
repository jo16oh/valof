import type { Named as Imported } from "./routed.ts";

// Types of the same name as an exported payload type in another file.
type Named = { name: string };
export const own = (named: Named): string => named.name;
export const renamed = (named: Imported): string => named.name;
